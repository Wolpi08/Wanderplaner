import { $t, LOCALE } from './i18n.js';
// Kleine Hilfsfunktionen für Formatierung, Geometrie und DOM.

export const R_EARTH = 6371008.8;
const toRad = (d) => (d * Math.PI) / 180;

export function haversine(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmtInt = (v) => (Number.isFinite(v) ? nf0.format(v) : '–');
export const fmtKm = (m) => (Number.isFinite(m) ? `${nf1.format(m / 1000)} km` : '–');
export const fmtM = (m) => (Number.isFinite(m) ? `${nf0.format(m)} m` : '–');
export const fmt1 = (v) => (Number.isFinite(v) ? nf1.format(v) : '–');
const nf2 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt2 = (v) => (Number.isFinite(v) ? nf2.format(v) : '–');

export function fmtDur(hours) {
  if (!Number.isFinite(hours)) return '–';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')} h`;
}
export function fmtTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '–';
  return date.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}
export function fmtDate(iso) {
  if (!iso) return '–';
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function localIsoDate(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localIsoDate(d);
}
export function daysBetween(isoA, isoB) {
  return Math.round((new Date(`${isoB}T12:00:00`) - new Date(`${isoA}T12:00:00`)) / 86400000);
}
export function startDateTime(iso, hhmm) {
  const [h, m] = (hhmm || '08:00').split(':').map(Number);
  const d = new Date(`${iso}T00:00:00`);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}
// Stundenschlüssel wie bei Open-Meteo ("2026-07-12T14:00"), gerundet auf die nächste volle Stunde
export function hourKey(date) {
  const d = new Date(date.getTime() + 30 * 60000);
  d.setMinutes(0, 0, 0);
  return `${localIsoDate(d)}T${String(d.getHours()).padStart(2, '0')}:00`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// h('div.klasse', {attr}, kinder...) – kleines Hilfsmittel zum Bauen von Elementen
export function h(sel, attrs, ...children) {
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  let value;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'value') { value = v; continue; }
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  if (value !== undefined) el.value = value;
  return el;
}

// Hängt Elemente an; Listen werden aufgelöst, leere Werte (null/false) übersprungen
export function put(parent, ...items) {
  parent.append(...items.flat(Infinity).filter((x) => x != null && x !== false));
  return parent;
}

export function toast(msg, kind = 'info', ms = 4000) {
  const box = document.getElementById('toasts');
  const el = h(`div.toast.${kind}`, msg);
  box.append(el);
  setTimeout(() => el.classList.add('hide'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

export function asciiName(s) {
  return String(s || $t('Tour'))
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || $t('Tour');
}

// Schwierigkeitsgrade (SAC-Skala) mit Farben wie in der Legende
export const SAC_INFO = [
  { label: $t('Weg/Straße'), short: '–', color: '#8d8d8d' },
  { label: $t('T1 Wandern'), short: 'T1', color: '#d9a21b' },
  { label: $t('T2 Bergwandern'), short: 'T2', color: '#e5711d' },
  { label: $t('T3 anspruchsv. Bergwandern'), short: 'T3', color: '#d03b2f' },
  { label: $t('T4 Alpinwandern'), short: 'T4', color: '#2f63c8' },
  { label: $t('T5 anspruchsv. Alpinwandern'), short: 'T5', color: '#6a3cc0' },
  { label: $t('T6 schwieriges Alpinwandern'), short: 'T6', color: '#111111' },
];
export const FERRATA_COLOR = '#0b8a6b';
export const GLACIER_COLOR = '#29a8e0';
