'use strict';

// Inhalte. "foto" und "laut" liegen im Ordner media (Quellen: QUELLEN.md).
// "staerke" gleicht unterschiedlich laute Aufnahmen an.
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

/* ---------- Ton ---------- */
let tonanlage = null;
const geladen = new Map(); // Datei -> Versprechen auf den fertigen Laut
let lauf = 0;              // steigt bei jedem Stopp; alte Abläufe erkennen daran ihr Ende
let spielt = false;
let quelle = null;
let satz = null;

function tonWecken() {
  // "playback": Ton soll auch bei eingeschaltetem Stummmodus kommen.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* älteres iOS */ }
  if (!tonanlage || tonanlage.state === 'closed') {
    tonanlage = new AudioContext();
    geladen.clear();
  }
  if (tonanlage.state !== 'running') tonanlage.resume().catch(() => {});
}

function lautLaden(datei) {
  if (!geladen.has(datei)) {
    const v = fetch(datei)
      .then((a) => { if (!a.ok) throw new Error(datei); return a.arrayBuffer(); })
      .then((d) => tonanlage.decodeAudioData(d));
    v.catch(() => geladen.delete(datei));
    geladen.set(datei, v);
  }
  return geladen.get(datei);
}

function stopp() {
  lauf++;
  spielt = false;
  if (quelle) { try { quelle.stop(); } catch { /* schon zu Ende */ } quelle = null; }
  if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}

function sprechen(text) {
  return new Promise((fertig) => {
    if (!window.speechSynthesis) return fertig();
    satz = new SpeechSynthesisUtterance(text);
    satz.lang = 'de-DE';
    satz.rate = 0.85;
    const stimme = speechSynthesis.getVoices().find((s) => s.lang.replace('_', '-') === 'de-DE');
    if (stimme) satz.voice = stimme;
    satz.onend = satz.onerror = fertig;
    setTimeout(fertig, 3000); // falls iOS das Ende nicht meldet
    speechSynthesis.speak(satz);
  });
}

async function vorspielen(tier) {
  if (spielt) return; // weiteres Tippen stört den laufenden Ton nicht
  stopp();
  const meiner = lauf;
  spielt = true;
  try {
    tonWecken();
    const laut = lautLaden(tier.laut);
    laut.catch(() => {});
    await sprechen(tier.name);
    if (meiner !== lauf) return;
    const daten = await laut;
    if (meiner !== lauf) return;
    await new Promise((fertig) => {
      quelle = tonanlage.createBufferSource();
      quelle.buffer = daten;
      const regler = tonanlage.createGain();
      regler.gain.value = tier.staerke;
      quelle.connect(regler).connect(tonanlage.destination);
      quelle.onended = fertig;
      setTimeout(fertig, daten.duration * 1000 + 1000);
      quelle.start();
    });
  } catch { /* Ohne Ton bleibt das Bild trotzdem nutzbar. */ } finally {
    if (meiner === lauf) { spielt = false; quelle = null; }
  }
}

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
  $('bild').setAttribute('aria-label', TIERE[nr].name);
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
beiTippen($('haus'), () => { if (wechselErlaubt()) zeigen('start'); });
beiTippen($('zurueck'), () => { if (wechselErlaubt()) tierZeigen(nr - 1); });
beiTippen($('weiter'), () => { if (wechselErlaubt()) tierZeigen(nr + 1); });
beiTippen($('bild'), () => { if (performance.now() - letzterWechsel > 500) vorspielen(TIERE[nr]); });

document.addEventListener('visibilitychange', () => { if (document.hidden) stopp(); });

/* ---------- Offline ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { $('status').textContent = 'Offline bereit'; });
}
