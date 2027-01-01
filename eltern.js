'use strict';
/* ---------- Zugang: 3 Sekunden drücken, dann eine Rechenaufgabe ---------- */
let loesung = '';
let eingabe = '';
let halten = 0;
let frageEnde = 0;
function frageStellen() {
  const a = 3 + Math.floor(Math.random() * 7);
  const b = 4 + Math.floor(Math.random() * 6);
  loesung = String(a * b); // immer mindestens 12, also zwei Ziffern
  eingabe = '';
  $('aufgabe').textContent = a + ' × ' + b + ' = ';
  $('antwort').textContent = '';
}
function frageOeffnen() {
  frageStellen();
  zeigen('frage');
  clearTimeout(frageEnde);
  frageEnde = setTimeout(() => { if (!$('frage').hidden) heim(); }, 30000);
}
function ziffer(z) {
  eingabe += z;
  $('antwort').textContent = eingabe;
  if (eingabe.length < loesung.length) return;
  if (eingabe !== loesung) { frageStellen(); return; }
  clearTimeout(frageEnde);
  hinweis = '';
  sicher = null;
  elternZeichnen();
  zeigen('eltern');
  $('eltern').scrollTop = 0;
}
for (const k of document.querySelectorAll('.elternknopf')) {
  const loslassen = () => { clearTimeout(halten); k.classList.remove('gedrueckt'); };
  k.addEventListener('pointerdown', () => {
    loslassen();
    k.classList.add('gedrueckt');
    halten = setTimeout(() => { loslassen(); frageOeffnen(); }, 3000);
  });
  for (const art of ['pointerup', 'pointercancel', 'pointerleave']) k.addEventListener(art, loslassen);
}

/* ---------- Aufnehmen ---------- */
let rekorder = null;        // { schluessel, geraet, strom, verwerfen }
let mikrofonWartet = false; // solange das iPhone nach Erlaubnis fragt
let hinweis = '';

// Stille am Anfang und Ende abschneiden, Lautstärke an die Tierlaute angleichen.
function aufbereiten(daten) {
  const w = daten.getChannelData(0);
  const fenster = Math.round(daten.sampleRate / 50);
  const pegel = [];
  let spitze = 0;
  for (let i = 0; i + fenster <= w.length; i += fenster) {
    let summe = 0;
    for (let k = i; k < i + fenster; k++) { summe += w[k] * w[k]; spitze = Math.max(spitze, Math.abs(w[k])); }
    pegel.push(Math.sqrt(summe / fenster));
  }
  const laut = Math.max(0, ...pegel);
  if (laut < 0.003) return null; // nichts zu hören
  const hoerbar = (p) => p > laut * 0.06;
  const von = Math.max(0, pegel.findIndex(hoerbar) - 5) * fenster;
  const bis = (pegel.length - Math.max(0, [...pegel].reverse().findIndex(hoerbar) - 8)) * fenster;
  return alsWav(w.slice(von, bis), daten.sampleRate, Math.min(0.17 / laut, 0.95 / spitze, 12));
}
async function aufnahmeStarten(schluessel) {
  if (rekorder || mikrofonWartet) return;
  stopp();
  ausgabeSchliessen(); // Mikrofon und Wiedergabe nicht gleichzeitig
  hinweis = '';
  mikrofonWartet = true;
  let strom = null;
  try {
    strom = await navigator.mediaDevices.getUserMedia({ audio: true });
    if ($('eltern').hidden || document.hidden) throw new DOMException('', 'AbortError');
    const geraet = new MediaRecorder(strom);
    const teile = [];
    const r = { schluessel, geraet, strom, verwerfen: false };
    geraet.ondataavailable = (e) => teile.push(e.data);
    geraet.onstop = () => aufnahmeFertig(r, teile);
    geraet.start();
    r.ende = setTimeout(aufnahmeStoppen, 8000);
    rekorder = r;
  } catch (f) {
    strom?.getTracks().forEach((t) => t.stop());
    if (f.name === 'NotAllowedError') hinweis = 'Die App darf das Mikrofon noch nicht benutzen. Tippt noch einmal auf „Aufnehmen“ und dann auf „Erlauben“.';
    else if (f.name !== 'AbortError') hinweis = 'Die Aufnahme konnte nicht starten (' + f.name + ').';
  }
  mikrofonWartet = false;
  elternZeichnen();
}
function aufnahmeStoppen() {
  if (rekorder && rekorder.geraet.state !== 'inactive') rekorder.geraet.stop();
}
function aufnahmeAbbrechen() {
  if (rekorder) { rekorder.verwerfen = true; aufnahmeStoppen(); }
}
async function aufnahmeFertig(r, teile) {
  clearTimeout(r.ende);
  r.strom.getTracks().forEach((t) => t.stop()); // Mikrofon sofort wieder aus
  try {
    if (!r.verwerfen) {
      const wav = aufbereiten(await entschluesseln(await new Blob(teile, { type: r.geraet.mimeType }).arrayBuffer()));
      if (wav) await sichern(r.schluessel, wav); // erst jetzt wird eine alte Aufnahme ersetzt
      else hinweis = 'Es war nichts zu hören. Bitte noch einmal aufnehmen.';
    }
  } catch (f) { hinweis = 'Die Aufnahme wurde nicht gespeichert (' + f.name + ').'; }
  rekorder = null;
  elternZeichnen();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopp(); aufnahmeAbbrechen(); } });

/* ---------- Fotos ---------- */
// Verkleinert das Foto. Ort und andere Zusatzangaben des Originals gehen dabei verloren.
async function fotoVerkleinern(datei) {
  const adresse = URL.createObjectURL(datei);
  try {
    const bild = new Image();
    bild.src = adresse;
    await bild.decode();
    const f = Math.min(1, 1400 / Math.max(bild.naturalWidth, bild.naturalHeight));
    const flaeche = document.createElement('canvas');
    flaeche.width = Math.round(bild.naturalWidth * f);
    flaeche.height = Math.round(bild.naturalHeight * f);
    flaeche.getContext('2d').drawImage(bild, 0, 0, flaeche.width, flaeche.height);
    const blob = await new Promise((fertig) => flaeche.toBlob(fertig, 'image/jpeg', 0.85));
    return await blob.arrayBuffer();
  } finally { URL.revokeObjectURL(adresse); }
}

/* ---------- Bausteine ---------- */
let sicher = null;          // was gerade noch bestätigt werden muss
const offenes = new Set();  // aufgeklappte Abschnitte

function el(art, klasse = '', text = '') {
  const e = document.createElement(art);
  if (klasse) e.className = klasse;
  if (text) e.textContent = text;
  return e;
}
function knopf(text, tun, art = '') {
  const k = el('button', 'taste ' + art, text);
  beiTippen(k, () => { if (!k.disabled) tun(); });
  return k;
}
// Führt eine Änderung aus, meldet Fehler verständlich und zeichnet neu.
async function aendern(tun) {
  hinweis = '';
  try { await tun(); } catch (f) { hinweis = 'Das hat nicht geklappt (' + (f.name || 'Fehler') + '). Bitte noch einmal versuchen.'; }
  sicher = null;
  elternZeichnen();
}
function mitNachfrage(name, text, tun) {
  if (sicher !== name) return [knopf(text, () => { sicher = name; elternZeichnen(); })];
  return [knopf('Wirklich ' + text.toLowerCase(), () => aendern(tun), 'rot'), knopf('Behalten', () => { sicher = null; elternZeichnen(); })];
}
function dateiKnopf(text, typ, tun) {
  const l = el('label', 'taste', text);
  const i = el('input');
  i.type = 'file';
  i.accept = typ;
  i.onchange = () => { if (i.files[0]) aendern(() => tun(i.files[0])); };
  l.append(i);
  return l;
}
function auswahl(werte, jetzt, tun) {
  const z = el('div', 'tasten');
  for (const [wert, text] of werte) {
    const k = knopf(text, () => aendern(() => tun(wert)), wert === jetzt ? 'an' : '');
    k.setAttribute('aria-pressed', wert === jetzt);
    z.append(k);
  }
  return z;
}
function abschnitt(id, titel, ...inhalt) {
  const d = el('details');
  d.open = offenes.has(id);
  d.ontoggle = () => (d.open ? offenes.add(id) : offenes.delete(id));
  d.append(el('summary', '', titel), ...inhalt);
  return d;
}
function tonZeile(titel, schluessel) {
  const z = el('div', 'teil');
  const t = el('div', 'tasten');
  const da = eigenes.has(schluessel);
  if (rekorder?.schluessel === schluessel) {
    z.append(el('p', 'klein', titel + ' – Aufnahme läuft, jetzt sprechen'));
    t.append(knopf('Stopp', aufnahmeStoppen, 'rot'));
  } else {
    z.append(el('p', 'klein', titel + (da ? ' – eigene Stimme' : ' – noch keine Aufnahme')));
    if (sicher !== schluessel) t.append(knopf(da ? 'Neu aufnehmen' : 'Aufnehmen', () => { sicher = null; aufnahmeStarten(schluessel); }));
    if (da) {
      const [, art, id] = schluessel.split(':');
      if (sicher !== schluessel) t.append(knopf('Anhören', () => { stopp(); aufnahmeSpielen(eigenerTon(art, { id })); }));
      t.append(...mitNachfrage(schluessel, 'Löschen', () => entfernen(schluessel)));
    }
    if (rekorder) for (const k of t.children) k.disabled = true;
  }
  z.append(t);
  return z;
}
function fotoZeile(titel, d, zustand) {
  const schluessel = 'bild:' + d.id + (zustand ? ':' + zustand : '');
  const eigen = eigenes.has(schluessel);
  const quelle = foto(d, zustand);
  const z = el('div', 'teil mitbild');
  if (quelle) { const b = el('img', 'mini'); b.src = quelle; b.alt = ''; z.append(b); }
  const r = el('div');
  const t = el('div', 'tasten');
  if (sicher !== schluessel) t.append(dateiKnopf(quelle ? 'Foto ändern' : 'Foto hinzufügen', 'image/*', async (f) => sichern(schluessel, await fotoVerkleinern(f))));
  if (eigen && !familie().includes(d)) t.append(...mitNachfrage(schluessel, 'Löschen', () => entfernen(schluessel)));
  r.append(el('p', 'klein', titel + (quelle ? (eigen ? ' – eigenes Foto' : ' – mitgeliefert') : ' – fehlt noch')), t);
  z.append(r);
  return z;
}
const einstellen = (neu) => sichern('einstellungen', { ...einstellungen(), ...neu });
function sichtbarKnopf(d) {
  const ja = sichtbar(d);
  return knopf(ja ? 'Wird gezeigt' : 'Ausgeblendet', () => aendern(() => {
    const aus = einstellungen().aus.filter((i) => i !== d.id);
    return einstellen({ aus: ja ? [...aus, d.id] : aus });
  }), ja ? 'an' : '');
}
function eintrag(d, ...teile) {
  const t = el('div', 'tasten');
  t.append(sichtbarKnopf(d));
  const fehlt = d.aus ? !(foto(d, 'an') && foto(d, 'aus')) : !foto(d);
  return abschnitt('e:' + d.id, d.name + (fehlt ? ' (Foto fehlt)' : sichtbar(d) ? '' : ' (ausgeblendet)'), t, ...teile);
}

/* ---------- Sicherung ---------- */
let sicherung = null;
const alsBase64 = (daten) => new Promise((gut, schlecht) => {
  const l = new FileReader();
  l.onload = () => gut(l.result.slice(l.result.indexOf(',') + 1));
  l.onerror = () => schlecht(l.error);
  l.readAsDataURL(new Blob([daten]));
});
async function sicherungErstellen() {
  const eintraege = [];
  for (const [n, w] of eigenes) eintraege.push(w instanceof ArrayBuffer ? [n, 'datei', await alsBase64(w)] : [n, 'wert', w]);
  const text = JSON.stringify({ art: 'schau-mal-sicherung', fassung: 1, eintraege });
  sicherung = new File([text], 'sicherung-' + new Date().toISOString().slice(0, 10) + '.json', { type: 'application/json' });
}
async function sicherungTeilen() {
  if (navigator.canShare?.({ files: [sicherung] })) {
    try { await navigator.share({ files: [sicherung] }); } catch (f) { if (f.name !== 'AbortError') throw f; }
    return;
  }
  const a = el('a');
  a.href = URL.createObjectURL(sicherung);
  a.download = sicherung.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
let einspielen = null;
async function sicherungLesen(datei) {
  const falsch = new DOMException('', 'Keine gültige Sicherung');
  let s;
  try { s = JSON.parse(await datei.text()); } catch { throw falsch; }
  if (s?.art !== 'schau-mal-sicherung' || s.fassung !== 1 || !Array.isArray(s.eintraege)) throw falsch;
  einspielen = s.eintraege.map(([n, art, w]) => {
    if (art === 'datei' && /^(ton|bild):[\w:-]+$/.test(n)) return [n, Uint8Array.from(atob(w), (z) => z.charCodeAt(0)).buffer];
    if (art === 'wert' && n === 'familie' && Array.isArray(w) && w.every((p) => /^[\w-]+$/.test(p.id) && typeof p.name === 'string')) return [n, w];
    if (art === 'wert' && n === 'einstellungen' && w && Array.isArray(w.aus) && w.minuten > 0 && w.lautstaerke > 0) return [n, w];
    throw falsch;
  });
}
async function sicherungEinspielen() {
  // Alles oder nichts: Schlägt etwas fehl, bleibt der alte Stand erhalten.
  await speicher('readwrite', (s) => { s.clear(); for (const [n, w] of einspielen) s.put(w, n); });
  einspielen = null;
  await allesLaden();
}

/* ---------- Elternbereich zeichnen ---------- */
function elternZeichnen() {
  const e = einstellungen();
  const hinweisFoto = 'Eigene Fotos und Aufnahmen bleiben nur auf diesem Gerät.';

  const runde = el('div', 'karte');
  const rest = Math.max(0, Math.ceil((e.minuten * 60 - zeit.sekunden) / 60));
  const rundeKnopf = el('div', 'tasten');
  rundeKnopf.append(knopf('Neue Runde starten', () => { aufnahmeAbbrechen(); neueRunde(); heim(); }, 'an'));
  runde.append(el('p', '', zeit.ende ? 'Die Spielzeit ist zu Ende.' : `Noch etwa ${rest} Min. Spielzeit.`), rundeKnopf);

  const bereiche = BEREICHE.map((b) => {
    const z = el('div', 'schaltzeile');
    const ja = e.bereiche[b.id];
    const leer = !inhalteVon(b.id).length;
    z.append(el('span', '', b.name + (leer ? ' (noch ohne Fotos)' : '')),
      knopf(ja ? 'An' : 'Aus', () => aendern(() => einstellen({ bereiche: { ...e.bereiche, [b.id]: !ja } })), ja ? 'an' : ''));
    return z;
  });

  const personen = familie().map((p) => {
    const name = el('input', 'namensfeld');
    name.value = p.name;
    name.maxLength = 30;
    name.setAttribute('aria-label', 'Name');
    name.onchange = () => aendern(() => sichern('familie', familie().map((x) => (x === p ? { ...p, name: name.value.trim() || p.name } : x))));
    const weg = el('div', 'tasten');
    weg.append(...mitNachfrage('person:' + p.id, 'Person löschen', async () => {
      await sichern('familie', familie().filter((x) => x !== p));
      await entfernen('bild:' + p.id, 'ton:wort:' + p.id);
    }));
    return eintrag(p, name, fotoZeile('Foto', p), tonZeile('Stimme', 'ton:wort:' + p.id), weg);
  });
  const neu = el('div', 'tasten');
  neu.append(knopf('Person hinzufügen', () => aendern(async () => {
    const id = 'p' + Date.now().toString(36);
    await sichern('familie', [...familie(), { id, name: 'Neue Person' }]);
    offenes.add('e:' + id);
  })));

  const tiere = TIERE.map((d) => eintrag(d, fotoZeile('Foto', d), tonZeile('Name: „' + d.name + '“', 'ton:wort:' + d.id), tonZeile('Frage: „' + TEXTE.frage(d) + '“', 'ton:frage:' + d.id)));
  const dinge = DINGE.map((d) => eintrag(d, fotoZeile('Foto', d), tonZeile('Name: „' + d.name + '“', 'ton:wort:' + d.id),
    tonZeile('Frage: „' + TEXTE.frage(d) + '“', 'ton:frage:' + d.id), tonZeile('Jetzt in echt: „' + TEXTE.suche(d) + '“', 'ton:suche:' + d.id)));
  const farben = FARBEN.map((d) => eintrag(d, fotoZeile('Bild', d), tonZeile('Name: „' + d.name + '“', 'ton:wort:' + d.id), tonZeile('Frage: „' + TEXTE.frage(d) + '“', 'ton:frage:' + d.id)));
  const schalter = SCHALTER.map((d) => eintrag(d, fotoZeile(d.aus, d, 'aus'), fotoZeile(d.an, d, 'an'), tonZeile('Name: „' + d.name + '“', 'ton:wort:' + d.id)));

  const sich = el('div', 'tasten');
  if (einspielen) {
    sich.append(knopf('Alles ersetzen', () => aendern(sicherungEinspielen), 'rot'), knopf('Abbrechen', () => { einspielen = null; elternZeichnen(); }));
  } else {
    sich.append(sicherung ? knopf('Datei speichern', () => aendern(sicherungTeilen), 'an') : knopf('Sicherung erstellen', () => aendern(sicherungErstellen)),
      dateiKnopf('Sicherung einspielen', '.json,application/json', sicherungLesen));
  }

  $('hinweis').textContent = hinweis;
  $('abschnitte').replaceChildren(
    runde,
    abschnitt('bereiche', 'Bereiche ein- und ausschalten', ...bereiche),
    abschnitt('familie', 'Meine Familie', el('p', 'klein', hinweisFoto), ...personen, neu),
    abschnitt('tiere', 'Tiere', ...tiere),
    abschnitt('farben', 'Farben', el('p', 'klein', 'Die Farben kommen auch bei „Wo ist ...?“ vor, solange der Bereich Farben an ist.'), ...farben),
    abschnitt('dinge', 'Alltagsdinge und Jetzt in echt', el('p', 'klein', 'Am schönsten sind Fotos von euren eigenen Sachen. ' + hinweisFoto), ...dinge),
    abschnitt('schalter', 'An und aus', el('p', 'klein', 'Fotografiert beide Zustände am besten vom selben Platz aus.'), ...schalter),
    abschnitt('zeit', 'Spielzeit und Lautstärke',
      el('p', 'klein', 'Ruhiges Ende nach'), auswahl([[3, '3 Min.'], [5, '5 Min.'], [10, '10 Min.'], [15, '15 Min.']], e.minuten, (minuten) => einstellen({ minuten })),
      el('p', 'klein', 'Lautstärke'), auswahl([[0.35, 'Leise'], [0.65, 'Mittel'], [1, 'Normal']], e.lautstaerke, async (lautstaerke) => {
        await einstellen({ lautstaerke });
        for (const d of [...TIERE, ...SCHALTER]) for (const a of [d.laut, d.laute?.an, d.laute?.aus]) if (a) tonVerwerfen(a);
        for (const a of eigeneToene.values()) tonVerwerfen(a);
      })),
    abschnitt('sicherung', 'Sicherung',
      el('p', 'klein', einspielen ? 'Die Datei ist in Ordnung. Alle jetzigen eigenen Inhalte auf diesem Gerät werden durch die Sicherung ersetzt.'
        : 'Die Datei enthält eure Fotos, Aufnahmen und Namen, ohne Passwortschutz. Bewahrt sie privat auf. Wird die App vom iPhone gelöscht, hilft nur diese Datei.'), sich),
  );
  $('status').textContent = ['Version ' + VERSION, offline && 'Offline bereit', tonFehler && 'Ton: ' + tonFehler].filter(Boolean).join(' · ');
}
for (const z of '1234567890') $('ziffern').append(knopf(z, () => ziffer(z)));
beiTippen($('abbrechen'), () => heim());
beiTippen($('fertig'), () => { aufnahmeAbbrechen(); sicherung = einspielen = null; heim(); });
