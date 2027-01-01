'use strict';
const VERSION = 7;

// Mitgelieferte Inhalte (Quellen: QUELLEN.md). "staerke" gleicht unterschiedlich laute Aufnahmen an.
// Einträge ohne "foto" erscheinen erst, wenn Eltern ein eigenes Foto hinzufügen.
const TIERE = [
  { id: 'hund', name: 'Hund', art: 'der', foto: 'media/hund.jpg', laut: { datei: 'media/hund.mp3', staerke: 0.4 } },
  { id: 'katze', name: 'Katze', art: 'die', foto: 'media/katze.jpg', laut: { datei: 'media/katze.mp3', staerke: 2 } },
  { id: 'kuh', name: 'Kuh', art: 'die', foto: 'media/kuh.jpg', laut: { datei: 'media/kuh.mp3', staerke: 0.65 } },
  { id: 'schaf', name: 'Schaf', art: 'das', foto: 'media/schaf.jpg', laut: { datei: 'media/schaf.m4a', staerke: 1 } },
  { id: 'pferd', name: 'Pferd', art: 'das', foto: 'media/pferd.jpg', laut: { datei: 'media/pferd.m4a', staerke: 1 } },
  { id: 'ente', name: 'Ente', art: 'die', foto: 'media/ente.jpg', laut: { datei: 'media/ente.m4a', staerke: 1 } },
  { id: 'huhn', name: 'Huhn', art: 'das', foto: 'media/huhn.jpg', laut: { datei: 'media/huhn.m4a', staerke: 1 } },
  { id: 'frosch', name: 'Frosch', art: 'der', foto: 'media/frosch.jpg', laut: { datei: 'media/frosch.m4a', staerke: 0.55 } },
];
const DINGE = [
  { id: 'loeffel', name: 'Löffel', art: 'der', einen: 'einen Löffel' },
  { id: 'ball', name: 'Ball', art: 'der', einen: 'einen Ball' },
  { id: 'schuh', name: 'Schuh', art: 'der', einen: 'einen Schuh' },
  { id: 'tasse', name: 'Tasse', art: 'die', einen: 'eine Tasse' },
  { id: 'buch', name: 'Buch', art: 'das', einen: 'ein Buch' },
  { id: 'bett', name: 'Bett', art: 'das', einen: 'ein Bett' },
  { id: 'jacke', name: 'Jacke', art: 'die', einen: 'eine Jacke' },
  { id: 'zahnbuerste', name: 'Zahnbürste', art: 'die', einen: 'eine Zahnbürste' },
];
// Ruhige, einfarbige Tafeln. Eltern können stattdessen etwas Echtes in dieser Farbe fotografieren.
const FARBEN = [
  { id: 'rot', name: 'Rot', foto: 'media/farbe-rot.png' },
  { id: 'blau', name: 'Blau', foto: 'media/farbe-blau.png' },
  { id: 'gelb', name: 'Gelb', foto: 'media/farbe-gelb.png' },
  { id: 'gruen', name: 'Grün', foto: 'media/farbe-gruen.png' },
  { id: 'orange', name: 'Orange', foto: 'media/farbe-orange.png' },
  { id: 'lila', name: 'Lila', foto: 'media/farbe-lila.png' },
];
// Brauchen je zwei Fotos: aus und an (oder zu und offen).
const SCHALTER = [
  { id: 'lampe', name: 'Lampe', aus: 'Lampe aus', an: 'Lampe an', laute: { an: { datei: 'media/licht.m4a', staerke: 1 }, aus: { datei: 'media/licht.m4a', staerke: 1 } } },
  { id: 'tuer', name: 'Tür', aus: 'Tür zu', an: 'Tür offen', laute: { an: { datei: 'media/tuer-auf.m4a', staerke: 1 }, aus: { datei: 'media/tuer-zu.m4a', staerke: 1 } } },
  { id: 'wasserhahn', name: 'Wasserhahn', aus: 'Wasser aus', an: 'Wasser an', laute: { an: { datei: 'media/wasser.m4a', staerke: 1 } } },
];
const BEREICHE = [
  { id: 'familie', name: 'Meine Familie' },
  { id: 'tiere', name: 'Tiere' },
  { id: 'farben', name: 'Farben', bild: 'media/farben.png' },
  { id: 'dinge', name: 'Alltagsdinge' },
  { id: 'wo', name: 'Wo ist ...?' },
  { id: 'schalter', name: 'An und aus' },
  { id: 'echt', name: 'Jetzt in echt' },
];
const STANDARD = {
  bereiche: { familie: true, tiere: true, farben: true, dinge: false, wo: false, schalter: false, echt: true },
  aus: [],        // ausgeblendete Einträge
  minuten: 5,
  lautstaerke: 1,
};
const TEXTE = {
  wort: (d) => d.name,
  frage: (d) => `Wo ist ${d.art ? d.art + ' ' : ''}${d.name}?`,
  suche: (d) => `Findet ihr ${d.einen}?`,
};
// Für das ruhige Ende, falls es noch keine Fotos für "Jetzt in echt" gibt.
const IDEEN = ['Findet ihr etwas Weiches?', 'Findet ihr einen Ball?', 'Findet ihr etwas Rotes?', 'Findet ihr eure Schuhe?'];
