// Höhenprofil: Fläche eingefärbt nach Schwierigkeit, Uhrzeiten oben, Hütten/Gipfel als Symbole.
import { SAC_INFO, FERRATA_COLOR, fmtInt, fmt1, fmtTime } from './util.js';
import { gradeAt } from './analysis.js';
import { POI_ICON } from './map.js';

export class Profile {
  constructor(canvas, tooltip, { onHover }) {
    this.cv = canvas;
    this.tip = tooltip;
    this.onHover = onHover;
    this.track = null;
    this.start = null;
    this.pois = [];
    this.hoverIdx = null;
    new ResizeObserver(() => this.draw()).observe(canvas.parentElement);
    canvas.addEventListener('mousemove', (e) => this.move(e));
    canvas.addEventListener('mouseleave', () => { this.hoverIdx = null; this.tip.hidden = true; this.draw(); this.onHover?.(null); });
  }

  set(track, startDate, pois) {
    this.track = track;
    this.start = startDate;
    this.pois = pois || [];
    this.draw();
  }

  layout() {
    const r = this.cv.parentElement.getBoundingClientRect();
    return { w: r.width, h: r.height, l: 54, rgt: 16, t: 26, b: 24 };
  }

  xOf(d, L) { return L.l + (d / this.track.dist) * (L.w - L.l - L.rgt); }

  move(e) {
    if (!this.track) return;
    const L = this.layout();
    const x = e.offsetX;
    const d = ((x - L.l) / (L.w - L.l - L.rgt)) * this.track.dist;
    const i = Math.max(0, Math.min(this.track.n - 1, Math.round(d / (this.track.dist / (this.track.n - 1)))));
    this.showIndex(i, true);
  }

  showIndex(i, fromProfile = false) {
    const T = this.track;
    if (!T || i == null) { this.hoverIdx = null; this.tip.hidden = true; this.draw(); return; }
    this.hoverIdx = i;
    this.draw();
    const L = this.layout();
    const t = new Date(this.start.getTime() + T.clock[i] * 3600000);
    const sac = T.line[i] ? 'Luftlinie (ohne Weg)' : T.fer[i] ? 'Klettersteig' : SAC_INFO[T.sac[i]].label;
    this.tip.innerHTML = `<b>${fmt1(T.d[i] / 1000)} km</b> · ${fmtInt(T.ele[i])} m<br>`
      + `ca. ${fmtTime(t)} Uhr · Steigung ${fmtInt(gradeAt(T, i))} %<br><span class="muted">${sac}</span>`;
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
    c.clearRect(0, 0, L.w, L.h);
    c.font = '11px system-ui, sans-serif';
    const T = this.track;
    if (!T) {
      c.fillStyle = '#7a7a7a';
      c.textAlign = 'center';
      c.fillText('Höhenprofil – klicke in die Karte, um Start und Ziel zu setzen', L.w / 2, L.h / 2);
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
    if (this.start) {
      c.fillStyle = '#8a6d3b';
      const t0 = this.start.getTime();
      const first = Math.ceil(t0 / 3600000) * 3600000;
      let i = 0;
      for (let t = first; t <= t0 + T.clock[T.n - 1] * 3600000; t += 3600000) {
        const hours = (t - t0) / 3600000;
        while (i < T.n - 1 && T.clock[i] < hours) i++;
        const xx = x(T.d[i]);
        c.fillText(`${new Date(t).getHours()} Uhr`, xx, 12);
        c.strokeStyle = 'rgba(138,109,59,0.25)';
        c.beginPath(); c.moveTo(xx + 0.5, 16); c.lineTo(xx + 0.5, L.t + plotH); c.stroke();
      }
    }

    // Fläche nach Schwierigkeit gefärbt
    for (let i = 1; i < T.n; i++) {
      const col = T.line[i] ? '#9e9e9e' : T.fer[i] ? FERRATA_COLOR : SAC_INFO[T.sac[i]].color;
      c.fillStyle = col + 'aa';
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

    // Gipfel, Hütten usw.
    c.font = '14px "Noto Color Emoji", system-ui, sans-serif';
    c.textAlign = 'center';
    for (const p of this.pois) {
      if (p.index == null) continue;
      const xx = x(T.d[p.index]);
      const yy = y(T.ele[p.index]);
      c.fillText(POI_ICON[p.kind] || '•', xx, yy - 6);
    }
    // höchster Punkt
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
