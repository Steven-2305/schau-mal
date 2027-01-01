'use strict';

// Inhalte. "foto" und "laut" liegen im Ordner media (Quellen: QUELLEN.md).
// "staerke" gleicht unterschiedlich laute Aufnahmen an.
const VERSION = 3;
const TIERE = [
  { name: 'Hund', foto: 'media/hund.jpg', laut: 'media/hund.mp3', staerke: 0.4 },
  { name: 'Katze', foto: 'media/katze.jpg', laut: 'media/katze.mp3', staerke: 2 },
  { name: 'Kuh', foto: 'media/kuh.jpg', laut: 'media/kuh.mp3', staerke: 0.65 },
];

const $ = (id) => document.getElementById(id);

/* ---------- Tippen ----------
   "pointerup" statt "click": funktioniert auch, wenn mehrere Finger
   oder die ganze Hand gleichzeitig auf dem Bildschirm liegen. */
function beiTippen(el, tun) {
  el.addEventListener('pointerup', (e) => { if (e.button === 0) tun(); });
  el.addEventListener('click', (e) => { if (e.detail === 0) tun(); }); // Tastatur, VoiceOver
}
for (const art of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'dblclick']) {
  document.addEventListener(art, (e) => e.preventDefault());
}
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

/* ---------- Ton ----------
   Laute laufen über fertige Audio-Elemente, die direkt beim Antippen starten.
   Das ist auf dem iPhone der zuverlässigste Weg, auch im Stummmodus. */
const toene = new Map(); // Datei -> Versprechen auf ein fertiges Audio-Element
let lauf = 0;            // steigt bei jedem Stopp; alte Abläufe erkennen daran ihr Ende
let spielt = false;
let aktuell = null;
let satz = null;
let tonFehler = '';      // wird klein auf der Startseite angezeigt, hilft beim Testen

// Lautstärke fest einrechnen: iPhones ignorieren die Lautstärke von Audio-Elementen.
function alsWav(daten, staerke) {
  const werte = daten.getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + werte.length * 2));
  const text = (ort, t) => [...t].forEach((z, i) => v.setUint8(ort + i, z.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + werte.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, daten.sampleRate, true); v.setUint32(28, daten.sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, werte.length * 2, true);
  werte.forEach((w, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, w * staerke)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}

function tonLaden(tier) {
  if (!toene.has(tier.laut)) {
    const v = (async () => {
      const antwort = await fetch(tier.laut);
      if (!antwort.ok) throw new Error(tier.laut);
      const daten = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await antwort.arrayBuffer());
      const ton = new Audio(URL.createObjectURL(alsWav(daten, tier.staerke)));
      ton.preload = 'auto';
      tier.ton = ton;
      return ton;
    })();
    v.catch(() => toene.delete(tier.laut)); // beim nächsten Tippen neu versuchen
    toene.set(tier.laut, v);
  }
  return toene.get(tier.laut);
}

function tonVerwerfen(tier) {
  if (tier.ton) { tier.ton.pause(); URL.revokeObjectURL(tier.ton.src); tier.ton = null; }
  toene.delete(tier.laut);
  tonLaden(tier).catch(() => {});
}

function stopp() {
  lauf++;
  spielt = false;
  if (aktuell) { aktuell.pause(); aktuell = null; }
  stilleAus();
  if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}

// Weiteres Tippen stört einen laufenden Ton nicht.
async function abspielen(tun) {
  if (spielt) return;
  stopp();
  const meiner = lauf;
  spielt = true;
  // Spätestens nach 9 Sekunden ist Tippen wieder möglich, egal was das iPhone meldet.
  const notbremse = new Promise((weiter) => setTimeout(weiter, 9000));
  try { await Promise.race([tun(() => meiner === lauf), notbremse]); } catch (f) { tonFehler = f.name; } finally {
    if (meiner === lauf) { spielt = false; aktuell = null; }
  }
}

const lautSpielen = (tier) => abspielen(async (nochAktuell) => {
  const ton = tier.ton || await tonLaden(tier);
  if (!nochAktuell()) return;
  aktuell = ton;
  ton.currentTime = 0;
  let steckt = false;
  try {
    const ende = new Promise((fertig) => {
      ton.onended = ton.onpause = ton.onerror = fertig;
      setTimeout(() => { if (nochAktuell() && ton.currentTime === 0) { steckt = true; fertig(); } }, 1500);
    });
    await Promise.race([ton.play().then(() => ende), ende]);
    if (steckt) throw new Error('Ton startet nicht');
  } catch (f) {
    if (nochAktuell()) tonVerwerfen(tier); // das nächste Tippen beginnt mit frischem Ton
    throw f;
  }
});

/* Die iPhone-Stimme allein schweigt im Stummmodus. Läuft gleichzeitig eine
   lautlose Tondatei, behandelt das iPhone beides als Medienton. */
const stille = new Audio(URL.createObjectURL(alsWav({ sampleRate: 44100, getChannelData: () => new Float32Array(44100) }, 1)));
stille.loop = true;
stille.preload = 'auto';
function tonArt(art) { try { if (navigator.audioSession) navigator.audioSession.type = art; } catch { /* älteres iOS */ } }
function stilleAn() { tonArt('playback'); stille.play().catch(() => {}); }
function stilleAus() { if (!stille.paused) stille.pause(); tonArt('auto'); }

const nameSprechen = (tier) => abspielen((nochAktuell) => new Promise((fertig) => {
  if (!window.speechSynthesis) return fertig();
  satz = new SpeechSynthesisUtterance(tier.name);
  satz.lang = 'de-DE';
  satz.rate = 0.85;
  satz.onend = satz.onerror = fertig;
  setTimeout(fertig, 3000); // falls iOS das Ende nicht meldet
  stilleAn();
  speechSynthesis.speak(satz);
}).finally(() => { if (nochAktuell()) stilleAus(); }));

TIERE.forEach((tier) => tonLaden(tier).catch(() => {}));

/* ---------- Ansichten ---------- */
let nr = 0;
let letzterWechsel = -Infinity;

function wechselErlaubt() { // schnelles Mehrfachtippen zählt nur einmal
  const jetzt = performance.now();
  if (jetzt - letzterWechsel < 500) return false;
  letzterWechsel = jetzt;
  return true;
}
function zeigen(id) {
  stopp();
  for (const a of document.querySelectorAll('.ansicht')) a.hidden = a.id !== id;
}
function tierZeigen(neu) {
  stopp();
  nr = (neu + TIERE.length) % TIERE.length;
  $('foto').src = TIERE[nr].foto;
  $('name').textContent = TIERE[nr].name;
  $('bild').setAttribute('aria-label', 'Laut: ' + TIERE[nr].name);
}

const kachel = document.createElement('button');
kachel.className = 'kachel';
const kachelBild = new Image();
kachelBild.src = TIERE[0].foto;
kachelBild.alt = '';
const kachelText = document.createElement('span');
kachelText.textContent = 'Tiere';
kachel.append(kachelBild, kachelText);
$('kacheln').append(kachel);

beiTippen(kachel, () => { if (wechselErlaubt()) { tierZeigen(0); zeigen('tiere'); } });
beiTippen($('haus'), () => { if (wechselErlaubt()) { zeigen('start'); statusZeigen(); } });
beiTippen($('zurueck'), () => { if (wechselErlaubt()) tierZeigen(nr - 1); });
beiTippen($('weiter'), () => { if (wechselErlaubt()) tierZeigen(nr + 1); });
const ruhig = () => performance.now() - letzterWechsel > 500;
beiTippen($('bild'), () => { if (ruhig()) lautSpielen(TIERE[nr]); });
beiTippen($('name'), () => { if (ruhig()) nameSprechen(TIERE[nr]); });

document.addEventListener('visibilitychange', () => { if (document.hidden) stopp(); });

/* ---------- Offline ---------- */
let offline = false;
function statusZeigen() {
  $('status').textContent = ['Version ' + VERSION, offline && 'Offline bereit', tonFehler && 'Ton: ' + tonFehler].filter(Boolean).join(' · ');
}
statusZeigen();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { offline = true; statusZeigen(); });
}
