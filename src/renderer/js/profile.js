// Höhenprofil: Fläche eingefärbt nach Schwierigkeit oder Hangneigung, Uhrzeiten oben,
// Tagesgrenzen bei Mehrtagestouren, Hütten/Gipfel als Symbole.
import { SAC_INFO, FERRATA_COLOR, GLACIER_COLOR, fmtInt, fmt1, fmtTime } from './util.js';
import { gradeAt } from './analysis.js';
import { POI_ICON } from './map.js';
import { $t } from './i18n.js';

export const SLOPE_PROFILE = [
  { min: 0, color: '#c9d3c0', label: $t('unter 25°') },
  { min: 25, color: '#9ccc65', label: '25–30°' },
  { min: 30, color: '#f2cf1d', label: '30–35°' },
  { min: 35, color: '#ff8c00', label: '35–40°' },
  { min: 40, color: '#e12828', label: '40–45°' },
  { min: 45, color: '#8c28aa', label: $t('über 45°') },
];
export function slopeColor(deg) {
  let c = SLOPE_PROFILE[0].color;
  for (const k of SLOPE_PROFILE) if ((deg ?? 0) >= k.min) c = k.color;
  return c;
}

export class Profile {
  constructor(canvas, tooltip, { onHover }) {
    this.cv = canvas;
    this.tip = tooltip;
    this.onHover = onHover;
    this.track = null;
    this.stages = [];
    this.pois = [];
    this.mode = 'sac';
    this.hoverIdx = null;
    new ResizeObserver(() => this.draw()).observe(canvas.parentElement);
    canvas.addEventListener('mousemove', (e) => this.move(e));
    canvas.addEventListener('mouseleave', () => { this.hoverIdx = null; this.tip.hidden = true; this.draw(); this.onHover?.(null); });
  }

  set(track, stages, pois) {
    this.track = track;
    this.stages = stages || [];
    this.pois = pois || [];
    this.draw();
  }
  setMode(mode) { this.mode = mode; this.draw(); }

  layout() {
    const r = this.cv.parentElement.getBoundingClientRect();
    return { w: r.width, h: r.height, l: 54, rgt: 16, t: 26, b: 24 };
  }

  xOf(d, L) { return L.l + (d / this.track.dist) * (L.w - L.l - L.rgt); }

  move(e) {
    if (!this.track) return;
    const L = this.layout();
    const d = ((e.offsetX - L.l) / (L.w - L.l - L.rgt)) * this.track.dist;
    const i = Math.max(0, Math.min(this.track.n - 1, Math.round(d / (this.track.dist / (this.track.n - 1)))));
    this.showIndex(i, true);
  }

  colorAt(i) {
    const T = this.track;
    if (this.mode === 'slope') return slopeColor(T.slope[i]);
    if (T.gl?.[i]) return GLACIER_COLOR;
    if (T.line[i]) return '#9e9e9e';
    if (T.fer[i]) return FERRATA_COLOR;
    return SAC_INFO[T.sac[i]].color;
  }

  showIndex(i, fromProfile = false) {
    const T = this.track;
    if (!T || i == null) { this.hoverIdx = null; this.tip.hidden = true; this.draw(); return; }
    this.hoverIdx = i;
    this.draw();
    const L = this.layout();
    const t = T.time ? new Date(T.time[i]) : null;
    const what = T.gl?.[i] ? $t('Gletscher{0}', T.glName[i] ? ` (${T.glName[i]})` : '')
      : T.line[i] ? $t('Luftlinie (ohne Weg)') : T.fer[i] ? $t('Klettersteig{0}', T.wn[i] ? ` ${T.wn[i]}` : '') : SAC_INFO[T.sac[i]].label;
    const day = this.stages.length > 1 ? $t('Tag {0} · ', T.stage[i] + 1) : '';
    this.tip.innerHTML = $t('<b>{0} km</b> · {1} m<br>', fmt1(T.d[i] / 1000), fmtInt(T.ele[i]))
      + $t('{0}ca. {1} Uhr · Steigung {2} %<br>', day, fmtTime(t), fmtInt(gradeAt(T, i)))
      + $t('<span class="muted">{0}{1}</span>', what, T.slope[i] != null ? $t(' · Gelände {0}°', fmtInt(T.slope[i])) : '');
    this.tip.hidden = false;
    const x = this.xOf(T.d[i], L);
    const tw = this.tip.offsetWidth;
    this.tip.style.left = `${Math.min(L.w - tw - 4, Math.max(4, x + 12))}px`;
    this.tip.style.top = '30px';
    if (fromProfile) this.onHover?.([T.lon[i], T.lat[i]]);
  }

  draw() {
    const L = this.layout();
    const dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.round(L.w * dpr);
    this.cv.height = Math.round(L.h * dpr);
    this.cv.style.width = `${L.w}px`;
    this.cv.style.height = `${L.h}px`;
    const c = this.cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#fffdf8';
    c.fillRect(0, 0, L.w, L.h);
    c.font = '11px system-ui, sans-serif';
    const T = this.track;
    if (!T) {
      c.fillStyle = '#7a7a7a';
      c.textAlign = 'center';
      c.fillText($t('Höhenprofil – klicke in die Karte, um Start und Ziel zu setzen'), L.w / 2, L.h / 2);
      return;
    }
    const plotW = L.w - L.l - L.rgt;
    const plotH = L.h - L.t - L.b;
    let lo = T.minEle; let hi = T.maxEle;
    const pad = Math.max(30, (hi - lo) * 0.08);
    lo = Math.floor((lo - pad) / 50) * 50; hi = Math.ceil((hi + pad) / 50) * 50;
    const y = (e) => L.t + plotH - ((e - lo) / (hi - lo)) * plotH;
    const x = (d) => L.l + (d / T.dist) * plotW;

    // Raster und Achsen
    const stepE = niceStep((hi - lo) / 4);
    c.strokeStyle = '#e3ded3'; c.fillStyle = '#6b6b6b'; c.textAlign = 'right'; c.lineWidth = 1;
    for (let e = Math.ceil(lo / stepE) * stepE; e <= hi; e += stepE) {
      c.beginPath(); c.moveTo(L.l, y(e) + 0.5); c.lineTo(L.w - L.rgt, y(e) + 0.5); c.stroke();
      c.fillText(`${fmtInt(e)} m`, L.l - 6, y(e) + 4);
    }
    const stepD = niceStep(T.dist / 1000 / 8) * 1000;
    c.textAlign = 'center';
    for (let d = 0; d <= T.dist + 1; d += stepD) c.fillText(`${fmt1(d / 1000)} km`, x(d), L.h - 7);

    // Uhrzeiten (volle Stunden) oben
    if (T.time) {
      c.fillStyle = '#8a6d3b';
      let lastX = -100;
      let lastHour = Math.floor(T.time[0] / 3600000);
      for (let i = 1; i < T.n; i++) {
        const hr = Math.floor(T.time[i] / 3600000);
        if (hr === lastHour) continue;
        lastHour = hr;
        if (T.stage && i > 0 && T.stage[i] !== T.stage[i - 1]) continue;
        const xx = x(T.d[i]);
        if (xx - lastX < 34) continue;
        lastX = xx;
        c.fillText($t('{0} Uhr', new Date(hr * 3600000).getHours()), xx, 12);
        c.strokeStyle = 'rgba(138,109,59,0.22)';
        c.beginPath(); c.moveTo(xx + 0.5, 16); c.lineTo(xx + 0.5, L.t + plotH); c.stroke();
      }
    }

    // Fläche nach Schwierigkeit bzw. Hangneigung
    for (let i = 1; i < T.n; i++) {
      c.fillStyle = `${this.colorAt(i)}b0`;
      c.beginPath();
      c.moveTo(x(T.d[i - 1]), y(lo));
      c.lineTo(x(T.d[i - 1]), y(T.ele[i - 1]));
      c.lineTo(x(T.d[i]), y(T.ele[i]));
      c.lineTo(x(T.d[i]) + 0.6, y(lo));
      c.closePath();
      c.fill();
    }
    c.strokeStyle = '#2b2b2b'; c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < T.n; i++) (i ? c.lineTo : c.moveTo).call(c, x(T.d[i]), y(T.ele[i]));
    c.stroke();

    // Tagesgrenzen
    if (this.stages.length > 1) {
      c.font = 'bold 11px system-ui, sans-serif';
      for (const st of this.stages) {
        const xx = x(T.d[st.i0]);
        if (st.index > 0) {
          c.strokeStyle = '#4b3f8f'; c.lineWidth = 2; c.setLineDash([5, 4]);
          c.beginPath(); c.moveTo(xx, L.t - 6); c.lineTo(xx, L.t + plotH); c.stroke();
          c.setLineDash([]);
        }
        c.fillStyle = '#4b3f8f'; c.textAlign = 'left';
        c.fillText($t('Tag {0}', st.index + 1), xx + 4, L.t + 10);
      }
      c.textAlign = 'center';
    }

    // Gipfel, Hütten usw.
    c.font = '14px "Noto Color Emoji", system-ui, sans-serif';
    c.textAlign = 'center';
    for (const p of this.pois) {
      if (p.index == null) continue;
      c.fillText(POI_ICON[p.kind] || '•', x(T.d[p.index]), y(T.ele[p.index]) - 6);
    }
    c.font = 'bold 11px system-ui, sans-serif';
    c.fillStyle = '#1f2a44';
    c.fillText(`▲ ${fmtInt(T.maxEle)} m`, Math.min(L.w - 40, Math.max(L.l + 30, x(T.d[T.maxIdx]))), Math.max(L.t + 10, y(T.maxEle) - 22));

    if (this.hoverIdx != null) {
      const xx = x(T.d[this.hoverIdx]);
      c.strokeStyle = '#1f2a44'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(xx + 0.5, L.t); c.lineTo(xx + 0.5, L.t + plotH); c.stroke();
      c.fillStyle = '#ffffff'; c.strokeStyle = '#1f2a44'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(xx, y(T.ele[this.hoverIdx]), 5, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
