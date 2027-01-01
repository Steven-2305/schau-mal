'use strict';
const $ = (id) => document.getElementById(id);

/* ---------- Tippen ----------
   "pointerup" statt "click": funktioniert auch, wenn mehrere Finger
   oder die ganze Hand gleichzeitig auf dem Bildschirm liegen. */
function beiTippen(el, tun) {
  el.addEventListener('pointerup', (e) => { if (e.button === 0) tun(); });
  el.addEventListener('click', (e) => { if (e.detail === 0) tun(); }); // Tastatur, VoiceOver
}
for (const art of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'dblclick']) {
  document.addEventListener(art, (e) => { if (!e.target.closest?.('input')) e.preventDefault(); });
}
document.addEventListener('touchmove', (e) => {
  if (!e.target.closest('.rollbar') || e.touches.length > 1) e.preventDefault(); // nur der Elternbereich darf rollen
}, { passive: false });

/* ---------- Eigene Inhalte: nur auf diesem Gerät ----------
   Fotos, Aufnahmen, Namen und Einstellungen liegen in der Datenbank des Browsers,
   getrennt von den Programmdateien. Updates ändern daran nichts, und nichts
   davon wird irgendwohin gesendet.
   Schlüssel: ton:<art>:<id>, bild:<id>, bild:<id>:an, bild:<id>:aus, familie, einstellungen */
const eigenes = new Map();
const datenbank = new Promise((gut, schlecht) => {
  const a = indexedDB.open('schau-mal-daten', 1);
  a.onupgradeneeded = () => a.result.createObjectStore('inhalt');
  a.onsuccess = () => gut(a.result);
  a.onerror = () => schlecht(a.error);
});
async function speicher(modus, tun) {
  const db = await datenbank;
  return new Promise((gut, schlecht) => {
    const t = db.transaction('inhalt', modus);
    const ergebnis = tun(t.objectStore('inhalt'));
    t.oncomplete = () => gut(ergebnis);
    t.onerror = t.onabort = () => schlecht(t.error || new Error('Speicher'));
  });
}
async function allesLaden() {
  const [namen, werte] = await speicher('readonly', (s) => [s.getAllKeys(), s.getAll()]);
  vergessen();
  eigenes.clear();
  namen.result.forEach((n, i) => eigenes.set(n, werte.result[i]));
}
async function sichern(schluessel, wert) {
  await speicher('readwrite', (s) => s.put(wert, schluessel));
  vergessen(schluessel);
  eigenes.set(schluessel, wert);
  navigator.storage?.persist?.().catch(() => {});
}
async function entfernen(...schluessel) {
  await speicher('readwrite', (s) => schluessel.forEach((n) => s.delete(n)));
  for (const n of schluessel) { vergessen(n); eigenes.delete(n); }
}
const einstellungen = () => {
  const e = eigenes.get('einstellungen') || {};
  return { ...STANDARD, ...e, bereiche: { ...STANDARD.bereiche, ...e.bereiche } };
};
const familie = () => eigenes.get('familie') || [];

// Fertige Bild-Adressen und Töne zu eigenen Inhalten
const bildAdressen = new Map();
const eigeneToene = new Map();
function vergessen(schluessel) {
  for (const n of schluessel ? [schluessel] : [...bildAdressen.keys(), ...eigeneToene.keys()]) {
    if (bildAdressen.has(n)) { URL.revokeObjectURL(bildAdressen.get(n)); bildAdressen.delete(n); }
    if (eigeneToene.has(n)) { tonVerwerfen(eigeneToene.get(n)); eigeneToene.delete(n); }
  }
}
function foto(d, zustand) {
  const n = 'bild:' + d.id + (zustand ? ':' + zustand : '');
  if (!eigenes.has(n)) return (zustand ? d.fotos?.[zustand] : d.foto) || null;
  if (!bildAdressen.has(n)) bildAdressen.set(n, URL.createObjectURL(new Blob([eigenes.get(n)], { type: 'image/jpeg' })));
  return bildAdressen.get(n);
}
function eigenerTon(art, d) {
  const n = `ton:${art}:${d.id}`;
  if (!eigenes.has(n)) return null;
  if (!eigeneToene.has(n)) eigeneToene.set(n, { wav: eigenes.get(n), staerke: 1 });
  return eigeneToene.get(n);
}

const sichtbar = (d) => !einstellungen().aus.includes(d.id);
function inhalteVon(bereich) {
  const mitFoto = (l) => l.filter((d) => sichtbar(d) && foto(d));
  if (bereich === 'familie') return mitFoto(familie());
  if (bereich === 'tiere') return mitFoto(TIERE);
  if (bereich === 'farben') return mitFoto(FARBEN);
  if (bereich === 'dinge' || bereich === 'echt') return mitFoto(DINGE);
  if (bereich === 'schalter') return SCHALTER.filter((d) => sichtbar(d) && foto(d, 'an') && foto(d, 'aus'));
  const farben = einstellungen().bereiche.farben ? mitFoto(FARBEN) : [];
  const paare = [mitFoto(TIERE), mitFoto(DINGE), farben].filter((l) => l.length > 1);
  return paare.flat();
}

/* ---------- Ton ----------
   Die Töne laufen als Live-Strom über ein einziges Audio-Element. So sind sie auf dem
   iPhone auch im Stummmodus zu hören, und es erscheint keine Musikanzeige. Dafür darf
   nirgends navigator.mediaSession oder navigator.audioSession.type gesetzt werden. */
let lauf = 0;            // steigt bei jedem Stopp; alte Abläufe erkennen daran ihr Ende
let spielt = false;
let aktuell = null;
let satz = null;
let tonFehler = '';      // steht klein im Elternbereich, hilft beim Testen

// Für Aufnahmen und für den Ersatzweg.
function alsWav(werte, rate, staerke) {
  const v = new DataView(new ArrayBuffer(44 + werte.length * 2));
  const text = (ort, t) => [...t].forEach((z, i) => v.setUint8(ort + i, z.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + werte.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, werte.length * 2, true);
  werte.forEach((w, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, w * staerke)) * 32767, true));
  return v.buffer;
}
const entschluesseln = (daten) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(daten);

// Eine Aufnahme hat entweder eine "datei" (mitgeliefert) oder "wav" (selbst aufgenommen).
function tonLaden(a) {
  a.laedt ??= (async () => {
    let roh = a.wav?.slice(0);
    if (!roh) {
      const antwort = await fetch(a.datei);
      if (!antwort.ok) throw new Error(a.datei);
      roh = await antwort.arrayBuffer();
    }
    const daten = await entschluesseln(roh);
    const staerke = a.staerke * einstellungen().lautstaerke;
    const klang = new AudioBuffer({ length: daten.length, numberOfChannels: 1, sampleRate: daten.sampleRate });
    klang.copyToChannel(daten.getChannelData(0).map((w) => Math.max(-1, Math.min(1, w * staerke))), 0);
    a.klang = klang;
    return klang;
  })();
  a.laedt.catch(() => { a.laedt = null; }); // beim nächsten Tippen neu versuchen
  return a.laedt;
}
function tonVerwerfen(a) { a.klang = a.laedt = null; }
const vorladen = (a) => { if (a) tonLaden(a).catch(() => {}); };

let ausgabe = null;      // Tonwerk, Live-Strom und Audio-Element
let pause = 0;
let fehlstarts = 0;
// Muss direkt beim Antippen laufen, sonst erlaubt das iPhone keinen Ton.
function ausgabeWecken() {
  clearTimeout(pause);
  if (!ausgabe) {
    const werk = new AudioContext();
    const strom = werk.createMediaStreamDestination();
    const element = new Audio();
    element.srcObject = strom.stream;
    ausgabe = { werk, strom, element };
  }
  return Promise.all([ausgabe.werk.resume(), ausgabe.element.play()]);
}
function ausgabeRuhen() { // kurz warten, damit das Ende nicht abgeschnitten wird
  clearTimeout(pause);
  pause = setTimeout(() => { ausgabe?.element.pause(); ausgabe?.werk.suspend().catch(() => {}); }, 400);
}
function ausgabeSchliessen() { // das iPhone gibt den Ton danach ganz frei
  clearTimeout(pause);
  if (!ausgabe) return;
  ausgabe.element.pause();
  ausgabe.element.srcObject = null;
  ausgabe.werk.close().catch(() => {});
  ausgabe = null;
}

function stopp() {
  lauf++;
  spielt = false;
  if (aktuell) { aktuell(); aktuell = null; }
  if (ausgabe) ausgabeRuhen();
  if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopp(); ausgabeSchliessen(); } });
window.addEventListener('pagehide', ausgabeSchliessen);

// Weiteres Tippen stört einen laufenden Ton nicht.
async function abspielen(tun) {
  if (spielt) return;
  stopp();
  const meiner = lauf;
  spielt = true;
  // Spätestens nach 10 Sekunden ist Tippen wieder möglich, egal was das iPhone meldet.
  const notbremse = new Promise((weiter) => setTimeout(weiter, 10000));
  try { await Promise.race([tun(() => meiner === lauf), notbremse]); } catch (f) { tonFehler = f.name; } finally {
    if (meiner === lauf) { spielt = false; aktuell = null; }
  }
}
const nachZeit = (ms) => new Promise((_, fehler) => setTimeout(() => fehler(new Error('Ton startet nicht')), ms));
const aufnahmeSpielen = (a) => abspielen(async (nochAktuell) => {
  if (fehlstarts > 1) return ersatzSpielen(a, nochAktuell);
  try {
    const wach = ausgabeWecken();
    wach.catch(() => {});
    const klang = a.klang || await tonLaden(a);
    await Promise.race([wach, nachZeit(1500)]);
    if (!nochAktuell()) return;
    const { werk, strom } = ausgabe;
    const quelle = new AudioBufferSourceNode(werk, { buffer: klang });
    quelle.connect(strom);
    const ende = new Promise((fertig) => { quelle.onended = fertig; });
    aktuell = () => quelle.stop();
    const start = werk.currentTime;
    quelle.start(start + 0.05);
    await Promise.race([ende, nachZeit(1500).catch((f) => { if (nochAktuell() && werk.currentTime === start) throw f; return ende; })]);
    fehlstarts = 0;
    if (nochAktuell()) ausgabeRuhen();
  } catch (f) {
    if (nochAktuell()) { if (a.klang) fehlstarts++; ausgabeSchliessen(); } // nächstes Tippen: alles frisch
    throw f;
  }
});
// Ersatzweg, falls der Live-Strom zweimal nicht startet: lieber mit Musikanzeige als ganz ohne Ton.
async function ersatzSpielen(a, nochAktuell) {
  const klang = a.klang || await tonLaden(a);
  if (!nochAktuell()) return;
  const ton = new Audio(URL.createObjectURL(new Blob([alsWav(klang.getChannelData(0), klang.sampleRate, 1)], { type: 'audio/wav' })));
  aktuell = () => ton.pause();
  const ende = new Promise((fertig) => { ton.onended = ton.onpause = ton.onerror = fertig; });
  try { await ton.play(); await ende; } finally { URL.revokeObjectURL(ton.src); }
}
// Ersatz, solange es keine eigene Aufnahme gibt. Im Stummmodus bleibt diese Stimme stumm.
const textSprechen = (text) => abspielen(() => new Promise((fertig) => {
  if (!window.speechSynthesis) return fertig();
  satz = new SpeechSynthesisUtterance(text);
  satz.lang = 'de-DE';
  satz.rate = 0.85;
  satz.volume = einstellungen().lautstaerke;
  satz.onend = satz.onerror = fertig;
  setTimeout(fertig, 5000); // falls iOS das Ende nicht meldet
  speechSynthesis.speak(satz);
}));
function sagen(art, d) {
  const a = eigenerTon(art, d);
  return a ? aufnahmeSpielen(a) : textSprechen(TEXTE[art](d));
}

/* ---------- Ansichten ---------- */
let letzterWechsel = -Infinity;
const ruhig = () => performance.now() - letzterWechsel > 500;
function wechselErlaubt() { // schnelles Mehrfachtippen zählt nur einmal
  if (!ruhig()) return false;
  letzterWechsel = performance.now();
  return true;
}
function zeigen(id) {
  stopp();
  letzterWechsel = performance.now();
  for (const a of document.querySelectorAll('.ansicht')) a.hidden = a.id !== id;
}
function heim() {
  if (zeit.ende) return endeZeigen();
  startZeichnen();
  zeigen('start');
}

/* Startseite */
function kachelBild(bereich, liste) {
  const tier = (id) => liste.find((d) => d.id === id) || liste[0];
  const d = bereich === 'tiere' ? tier('kuh') : bereich === 'wo' ? tier('pferd') : bereich === 'echt' ? liste[liste.length - 1] : liste[0];
  return bereich === 'schalter' ? foto(d, 'an') : foto(d);
}
function startZeichnen() {
  const offen = BEREICHE.map((b) => ({ ...b, liste: inhalteVon(b.id) }))
    .filter((b) => einstellungen().bereiche[b.id] && b.liste.length);
  const n = offen.length;
  const raster = { '--hs': n > 2 ? 2 : 1, '--hz': n > 2 ? Math.ceil(n / 2) : n || 1, '--qs': n > 6 ? 4 : n > 4 ? 3 : n || 1, '--qz': n > 4 ? 2 : 1 };
  for (const [k, w] of Object.entries(raster)) $('kacheln').style.setProperty(k, w);
  $('kacheln').classList.toggle('viele', n > 6);
  $('kacheln').replaceChildren(...offen.map((b) => {
    const k = document.createElement('button');
    k.className = 'kachel';
    const bild = new Image();
    bild.src = b.bild || kachelBild(b.id, b.liste);
    bild.alt = '';
    const text = document.createElement('span');
    text.textContent = b.name;
    k.append(bild, text);
    beiTippen(k, () => { if (wechselErlaubt()) oeffnen(b.id); });
    return k;
  }));
}

/* Ein großes Bild zum Blättern: Familie, Tiere, Alltagsdinge, An und aus, Jetzt in echt */
let bereich = '';
let liste = [];
let nr = 0;
const an = new Set(); // eingeschaltete Dinge
function oeffnen(b) {
  bereich = b;
  liste = inhalteVon(b);
  if (!liste.length) return;
  an.clear();
  if (b === 'wo') { zeigen('wo'); neueFrage(); return; }
  blaettern(0);
  zeigen('blatt');
}
const zustand = (d) => (an.has(d.id) ? 'an' : 'aus');
function blaettern(neu) {
  stopp();
  nr = (neu + liste.length) % liste.length;
  const d = liste[nr];
  const schalter = bereich === 'schalter';
  $('foto').src = schalter ? foto(d, zustand(d)) : foto(d);
  if (schalter) new Image().src = foto(d, an.has(d.id) ? 'aus' : 'an');
  const text = bereich === 'echt' ? TEXTE.suche(d) : d.name;
  $('name').textContent = text;
  $('bild').setAttribute('aria-label', text);
  for (const k of ['zurueck', 'weiter']) $(k).style.visibility = liste.length > 1 ? '' : 'hidden';
  vorladen(d.laut);
  vorladen(d.laute?.an);
  vorladen(d.laute?.aus);
  vorladen(eigenerTon(bereich === 'echt' ? 'suche' : 'wort', d));
}
function bildGetippt() {
  const d = liste[nr];
  if (bereich === 'schalter') {
    if (!an.delete(d.id)) an.add(d.id);
    $('foto').src = foto(d, zustand(d));
    stopp();
    if (d.laute?.[zustand(d)]) aufnahmeSpielen(d.laute[zustand(d)]);
  } else if (bereich === 'echt') sagen('suche', d);
  else if (d.laut) aufnahmeSpielen(d.laut);
  else sagen('wort', d);
}
let letzterSchalter = -Infinity;
beiTippen($('bild'), () => {
  if (!ruhig()) return;
  if (bereich === 'schalter') { // flächiges Tippen soll nicht flackern
    if (performance.now() - letzterSchalter < 300) return;
    letzterSchalter = performance.now();
  }
  bildGetippt();
});
beiTippen($('name'), () => { if (ruhig()) sagen(bereich === 'echt' ? 'suche' : 'wort', liste[nr]); });
beiTippen($('zurueck'), () => { if (wechselErlaubt()) blaettern(nr - 1); });
beiTippen($('weiter'), () => { if (wechselErlaubt()) blaettern(nr + 1); });
for (const h of document.querySelectorAll('.haus')) beiTippen(h, () => { if (wechselErlaubt()) heim(); });

/* Wo ist ...? Kein "Falsch": Es wird immer nur benannt, was angetippt wurde. */
let paar = [];
let gesucht = null;
function neueFrage() {
  stopp();
  const gruppen = [TIERE, DINGE, FARBEN].map((g) => liste.filter((d) => g.includes(d))).filter((g) => g.length > 1);
  const gruppe = [...gruppen[Math.floor(Math.random() * gruppen.length)]];
  const ziehen = (l) => l.splice(Math.floor(Math.random() * l.length), 1)[0];
  const neue = gruppe.filter((d) => d !== gesucht);
  gesucht = ziehen(neue);
  paar = [gesucht, ziehen(gruppe.filter((d) => d !== gesucht))];
  if (Math.random() < 0.5) paar.reverse();
  paar.forEach((d, i) => {
    const k = $('wahl' + i);
    k.firstElementChild.src = foto(d);
    k.setAttribute('aria-label', d.name);
    k.classList.remove('blass');
    vorladen(eigenerTon('wort', d));
  });
  $('fragetext').textContent = TEXTE.frage(gesucht);
  sagen('frage', gesucht);
}
[0, 1].forEach((i) => beiTippen($('wahl' + i), () => {
  if (!ruhig()) return;
  stopp();
  letzterWechsel = performance.now();
  sagen('wort', paar[i]);
  if (paar[i] === gesucht) $('wahl' + (1 - i)).classList.add('blass');
}));
beiTippen($('fragetext'), () => { if (ruhig()) sagen('frage', gesucht); });
beiTippen($('naechste'), () => { if (wechselErlaubt()) neueFrage(); });

/* Wischen: nach links weiter, nach rechts zurück. Ein Wischer zählt nicht als Tippen. */
function beiWischen(ansicht, weiter, zurueck) {
  const finger = new Map();
  ansicht.addEventListener('pointerdown', (e) => finger.set(e.pointerId, [e.clientX, e.clientY]), true);
  ansicht.addEventListener('pointercancel', (e) => finger.delete(e.pointerId), true);
  ansicht.addEventListener('pointerup', (e) => {
    const start = finger.get(e.pointerId);
    finger.delete(e.pointerId);
    if (!start) return;
    const x = e.clientX - start[0];
    if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(e.clientY - start[1])) return;
    e.stopPropagation();
    if (wechselErlaubt()) (x < 0 ? weiter : zurueck)();
  }, true);
}
beiWischen($('blatt'), () => { if (liste.length > 1) blaettern(nr + 1); }, () => { if (liste.length > 1) blaettern(nr - 1); });
beiWischen($('wo'), () => neueFrage(), () => {}); // hier gibt es kein Zurück

/* ---------- Zeitlimit und ruhiges Ende ---------- */
const heute = () => new Date().toDateString();
let zeit = { tag: heute(), sekunden: 0, ende: false };
try { zeit = { ...zeit, ...JSON.parse(localStorage.getItem('schau-mal-zeit')) }; } catch { /* erster Start */ }
if (!zeit.ende && zeit.tag !== heute()) zeit = { tag: heute(), sekunden: 0, ende: false };
const zeitMerken = () => { try { localStorage.setItem('schau-mal-zeit', JSON.stringify(zeit)); } catch { /* voll */ } };
function neueRunde() { zeit = { tag: heute(), sekunden: 0, ende: false }; idee = null; zeitMerken(); }

let idee = null;
function endeZeigen() {
  if (!idee) {
    const dinge = inhalteVon('echt');
    idee = dinge[Math.floor(Math.random() * dinge.length)] || { text: IDEEN[Math.floor(Math.random() * IDEEN.length)] };
  }
  const bild = idee.id ? foto(idee) : null;
  $('endbild').hidden = !bild;
  if (bild) $('endbild').src = bild;
  $('idee').textContent = idee.text || TEXTE.suche(idee);
  zeigen('ende');
}
beiTippen($('idee'), () => { if (ruhig()) idee.id ? sagen('suche', idee) : textSprechen(idee.text); });
setInterval(() => {
  const kindAnsicht = ['start', 'blatt', 'wo'].some((a) => !$(a).hidden);
  if (!bereit || document.hidden || !kindAnsicht) return;
  if (!zeit.ende) {
    zeit.sekunden++;
    if (zeit.sekunden >= einstellungen().minuten * 60) zeit.ende = true;
    zeitMerken();
  }
  if (zeit.ende && !spielt) endeZeigen(); // laufenden Ton noch ausklingen lassen
}, 1000);

/* ---------- Start ---------- */
let bereit = false;
let offline = false;
document.addEventListener('DOMContentLoaded', async () => {
  try { await allesLaden(); } catch { /* ohne Speicher laufen die mitgelieferten Inhalte */ }
  bereit = true;
  heim();
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { offline = true; });
}
