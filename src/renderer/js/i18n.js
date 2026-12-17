// Übersetzung: Deutsch ist die Ausgangssprache, Englisch kommt aus en.js.
// Die Sprache steht schon beim Laden fest (Adresse index.html?lang=en), damit auch feste Listen übersetzt werden.
import { EN } from './en.js';

const param = new URLSearchParams(location.search).get('lang');
export const LANG = param === 'en' ? 'en' : 'de';
export const LOCALE = LANG === 'en' ? 'en-GB' : 'de-DE';

// $t('Text mit {0} und {1}', a, b) – bei Englisch die Übersetzung, sonst der deutsche Text
export function $t(key, ...args) {
  let s = LANG === 'en' ? (EN[key] ?? key) : key;
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[i] !== undefined ? String(args[i]) : m));
  return s;
}

// Für den Fall, dass ein Text erst zur Laufzeit feststeht (z. B. gespeicherte Kategorienamen)
export const tx = (s) => (LANG === 'en' ? (EN[s] ?? s) : s);

// Statische Texte in index.html übersetzen (Elemente mit data-t, data-t-title, data-t-placeholder)
export function translateDom(root = document) {
  if (LANG === 'de') return;
  root.querySelectorAll('[data-t]').forEach((el) => {
    if (el.children.length === 0) el.textContent = tx(el.textContent.trim());
    else for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) n.textContent = ` ${tx(n.textContent.trim())} `;
  });
  root.querySelectorAll('[data-t-title]').forEach((el) => { el.title = tx(el.title); });
  root.querySelectorAll('[data-t-placeholder]').forEach((el) => { el.placeholder = tx(el.placeholder); });
  document.documentElement.lang = 'en';
}
