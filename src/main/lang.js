// Sprache für Texte aus dem Hauptprozess (Dialoge, Fehlermeldungen)
let lang = 'de';
export function setLang(l) { lang = l === 'en' ? 'en' : 'de'; }
export const getLang = () => lang;

const EN = {
  'Keine Route vorhanden': 'No route available',
  'Das ist keine Wanderplaner-Sicherung.': 'This is not a Wanderplaner backup.',
  'keine FIT-Datei': 'not a FIT file',
  'keine gültige ZIP-Datei': 'not a valid ZIP file',
  'In der ZIP-Datei ist keine .fit- oder .gpx-Datei.': 'The ZIP file contains no .fit or .gpx file.',
  'Speichern unter': 'Save as',
  'Ordner für die Kursdateien wählen': 'Choose a folder for the course files',
  'Track öffnen (GPX, FIT oder ZIP aus Garmin Connect)': 'Open track (GPX, FIT or ZIP from Garmin Connect)',
  'GPX-, FIT- oder ZIP-Dateien': 'GPX, FIT or ZIP files',
  'Aufzeichnungen auswählen (FIT, GPX oder ZIP aus Garmin Connect)': 'Choose recordings (FIT, GPX or ZIP from Garmin Connect)',
  'Garmin-Aufzeichnungen': 'Garmin recordings',
  'Als PDF speichern': 'Save as PDF',
  'Tourenzettel': 'Trip-plan',
  'Datensicherung speichern': 'Save backup',
  'Datensicherung öffnen': 'Open backup',
  'Wanderplaner-Sicherung': 'Wanderplaner backup',
  'Wanderplaner-Sicherung_': 'Wanderplaner-backup_',
  'Das ist keine Wanderplaner-Sicherung.': 'This is not a Wanderplaner backup.',
  'Keine Route erhalten': 'No route received',
  'Keine Klimadaten verfügbar': 'No climate data available',
  'Download fehlgeschlagen': 'Download failed',
};

export function tm(s, vars) {
  let r = lang === 'en' ? (EN[s] ?? s) : s;
  if (vars) for (const [k, v] of Object.entries(vars)) r = r.replaceAll(`{${k}}`, v);
  return r;
}
