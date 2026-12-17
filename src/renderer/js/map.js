// Karte (MapLibre): Hintergrundkarten, Wanderwege, Relief, 3D, Route, Punkte, Hütten & Co.
import { tileUrl } from './api.js';
import { SAC_INFO, FERRATA_COLOR, GLACIER_COLOR, h } from './util.js';
import { slopeTile } from './dem.js';
import { $t, LANG } from './i18n.js';

// Hangneigungs-Kacheln werden im Programm selbst aus dem Geländemodell berechnet
maplibregl.addProtocol('slope', async (params) => {
  const [z, x, y] = params.url.replace('slope://', '').split('?')[0].split('/').map(Number);
  return { data: await slopeTile(z, x, y) };
});

const link = (url, text) => `<a href="${url}">${text}</a>`;
const OSM = $t('© {0}-Mitwirkende', link('https://www.openstreetmap.org/copyright', 'OpenStreetMap'));
const YEAR = new Date().getFullYear();
export const BASES = [
  { id: 'otm', name: $t('Topokarte (OpenTopoMap)'), maxzoom: 17,
    attribution: $t('Karte © {0} (CC-BY-SA) · Daten {1}, SRTM', link('https://opentopomap.org', 'OpenTopoMap'), OSM) },
  { id: 'topplus', name: $t('Deutschland – amtliche Karte (BKG)'), maxzoom: 18,
    attribution: `© ${link('https://www.bkg.bund.de', 'Bundesamt für Kartographie und Geodäsie')} (${YEAR}), dl-de/by-2-0` },
  { id: 'bmap', name: $t('Österreich – basemap.at'), maxzoom: 19,
    attribution: $t('Datenquelle: {0}', link('https://basemap.at', 'basemap.at')) },
  { id: 'bmaportho', name: $t('Luftbild Österreich (basemap.at)'), maxzoom: 19,
    attribution: $t('Datenquelle: {0}', link('https://basemap.at', 'basemap.at')) },
  { id: 's2', name: $t('Satellit Europa (Sentinel-2)'), maxzoom: 15,
    // i18n-skip (feste Quellenangabe nach Vorgabe von EOX)
    attribution: `Sentinel-2 cloudless – ${link('https://s2maps.eu', 's2maps.eu')} by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)` },
];
const DEM_ATTR = $t('Höhen: {0} (SRTM, EU-DEM © Copernicus, data.gv.at) · Bayern: DGM1 © {1} (CC BY 4.0)',
  link('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Mapzen Terrain Tiles'),
  link('https://geodaten.bayern.de/opengeodata/', 'Bayerische Vermessungsverwaltung'));

export const POI_ICON = {
  peak: '⛰️', saddle: '⛰', hut: '🏠', shelter: '🛖', water: '🚰', spring: '💧', food: '🍽️', bus: '🚌', train: '🚆', lift: '🚡', glacier: '🧊',
};

export class MapView {
  constructor(container, handlers) {
    this.h = handlers;
    this.pointMarkers = [];
    this.poiMarkers = [];
    const sources = {};
    const layers = [];
    for (const b of BASES) {
      sources[`base-${b.id}`] = { type: 'raster', tiles: [tileUrl(b.id)], tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
      layers.push({ id: `base-${b.id}`, type: 'raster', source: `base-${b.id}`, layout: { visibility: 'none' } });
    }
    sources.dem = { type: 'raster-dem', tiles: [tileUrl('terrain')], tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: DEM_ATTR };
    sources['dem-hs'] = { type: 'raster-dem', tiles: [tileUrl('terrain')], tileSize: 256, maxzoom: 15, encoding: 'terrarium' };
    sources.hiking = { type: 'raster', tiles: [tileUrl('hiking')], tileSize: 256, maxzoom: 18,
      attribution: $t('Wanderwege: {0}', link('https://hiking.waymarkedtrails.org', 'Waymarked Trails')) };
    layers.push({ id: 'hillshade', type: 'hillshade', source: 'dem-hs', layout: { visibility: 'none' },
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#3d3d3d', 'hillshade-highlight-color': '#ffffff' } });
    sources.slope = { type: 'raster', tiles: ['slope://{z}/{x}/{y}'], tileSize: 256, minzoom: 11, maxzoom: 16 };
    layers.push({ id: 'slope', type: 'raster', source: 'slope', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.75, 'raster-resampling': 'nearest' } });
    layers.push({ id: 'hiking', type: 'raster', source: 'hiking', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.85 } });

    const empty = { type: 'FeatureCollection', features: [] };
    sources.route = { type: 'geojson', data: empty };
    sources.hover = { type: 'geojson', data: empty };
    sources.alts = { type: 'geojson', data: empty };
    sources.drag = { type: 'geojson', data: empty };
    layers.push(
      { id: 'alts-casing', type: 'line', source: 'alts', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': ['case', ['get', 'hi'], 10, 7], 'line-opacity': 0.9 } },
      { id: 'alts-line', type: 'line', source: 'alts', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'hi'], 6, 4], 'line-opacity': 0.95 } },
      { id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 9], 'line-opacity': 0.9 } },
      { id: 'route-line', type: 'line', source: 'route', filter: ['!=', ['get', 'dashed'], true], layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 5.5] } },
      { id: 'route-dashed', type: 'line', source: 'route', filter: ['==', ['get', 'dashed'], true],
        paint: { 'line-color': '#555555', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 5], 'line-dasharray': [1.5, 1.2] } },
      { id: 'route-hit', type: 'line', source: 'route', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 16 } },
      { id: 'drag-line', type: 'line', source: 'drag', paint: { 'line-color': '#1f2a44', 'line-width': 3, 'line-dasharray': [2, 1.5], 'line-opacity': 0.8 } },
      { id: 'hover', type: 'circle', source: 'hover',
        paint: { 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-stroke-color': '#1f2a44', 'circle-stroke-width': 3 } },
    );

    this.map = new maplibregl.Map({
      container,
      style: { version: 8, sources, layers },
      center: handlers.center || [11.0, 47.45],
      zoom: handlers.zoom || 10,
      maxPitch: 75,
      attributionControl: false,
      dragRotate: true,
    });
    this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    this.map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    this.ready = new Promise((r) => this.map.once('load', r));
    this.map.getCanvas().style.cursor = 'crosshair';

    // Route mit der Maus ziehen: neuer Zwischenpunkt dort, wo losgelassen wird
    this.map.on('mousedown', 'route-hit', (e) => {
      if (e.originalEvent.button !== 0 || e.originalEvent.target !== this.map.getCanvas()) return;
      e.preventDefault();
      const start = e.lngLat;
      const startPt = e.point;
      let moved = false;
      const onMove = (ev) => {
        if (!moved && Math.hypot(ev.point.x - startPt.x, ev.point.y - startPt.y) < 6) return;
        if (!moved) { moved = true; this.h.onRouteDragStart?.(start); }
        this.map.getCanvas().style.cursor = 'grabbing';
        this.h.onRouteDrag?.(ev.lngLat);
      };
      const onUp = (ev) => {
        this.map.off('mousemove', onMove);
        this.map.getCanvas().style.cursor = 'crosshair';
        if (moved) {
          this._suppressClick = true;
          setTimeout(() => { this._suppressClick = false; }, 50);
          this.h.onRouteDrop?.(start, ev.lngLat);
        }
      };
      this.map.on('mousemove', onMove);
      this.map.once('mouseup', onUp);
    });

    this.map.on('click', (e) => {
      if (this._suppressClick) return;
      const p = e.point;
      const hit = this.map.queryRenderedFeatures([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]], { layers: ['route-hit'] });
      if (hit.length) this.h.onRouteClick?.(e.lngLat);
      else this.h.onMapClick?.(e.lngLat);
    });
    this.map.on('mousemove', 'route-hit', (e) => {
      this.map.getCanvas().style.cursor = 'grab';
      this.h.onRouteHover?.(e.lngLat);
    });
    this.map.on('mouseleave', 'route-hit', () => {
      this.map.getCanvas().style.cursor = 'crosshair';
      this.h.onRouteHover?.(null);
    });
    this.map.on('moveend', () => this.h.onMoveEnd?.(this.map.getCenter(), this.map.getZoom()));
  }

  async setBase(id) {
    await this.ready;
    for (const b of BASES) this.map.setLayoutProperty(`base-${b.id}`, 'visibility', b.id === id ? 'visible' : 'none');
  }
  async setOverlay(name, on) {
    await this.ready;
    if (name === 'terrain3d') {
      if (on) {
        this.map.setTerrain({ source: 'dem', exaggeration: 1.2 });
        if (this.map.getPitch() < 30) this.map.easeTo({ pitch: 55, duration: 800 });
      } else {
        this.map.setTerrain(null);
        this.map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
      }
      return;
    }
    this.map.setLayoutProperty(name, 'visibility', on ? 'visible' : 'none');
  }

  // Route in gleichfarbige Abschnitte (nach Schwierigkeit) aufteilen
  async setTrack(track) {
    await this.ready;
    const features = [];
    if (track && track.n >= 2) {
      // Die Eigenschaften von Punkt i beschreiben den Abschnitt von i-1 nach i.
      const cls = (i) => (track.gl?.[i] ? 'G' : track.line[i] ? 'L' : track.fer[i] ? 'F' : String(track.sac[i]));
      const add = (k, coords) => features.push({
        type: 'Feature',
        properties: {
          color: k === 'G' ? GLACIER_COLOR : k === 'F' ? FERRATA_COLOR : k === 'L' ? '#555555' : SAC_INFO[Number(k)].color,
          dashed: k === 'L',
        },
        geometry: { type: 'LineString', coordinates: coords },
      });
      let run = cls(1);
      let coords = [[track.lon[0], track.lat[0]], [track.lon[1], track.lat[1]]];
      for (let i = 2; i < track.n; i++) {
        const c = cls(i);
        if (c !== run) {
          add(run, coords);
          coords = [coords[coords.length - 1]];
          run = c;
        }
        coords.push([track.lon[i], track.lat[i]]);
      }
      add(run, coords);
    }
    this.map.getSource('route').setData({ type: 'FeatureCollection', features });
  }

  // Hangneigung neu zeichnen (z. B. nachdem genaue Höhendaten geladen wurden)
  refreshSlope() {
    this.map.getSource('slope')?.setTiles([`slope://{z}/{x}/{y}?v=${Date.now()}`]);
  }

  setDragPreview(coords) {
    this.map.getSource('drag')?.setData({ type: 'FeatureCollection', features: coords ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] : [] });
  }

  // Wegvarianten: [{ coords: [[lon,lat],...], color, hi }]
  setAlternatives(list) {
    this.altMarkers?.forEach((m) => m.remove());
    this.altMarkers = [];
    this.map.getSource('alts')?.setData({ type: 'FeatureCollection', features: (list || []).map((a) => ({
      type: 'Feature', properties: { color: a.color, hi: !!a.hi }, geometry: { type: 'LineString', coordinates: a.coords },
    })) });
    for (const a of list || []) {
      if (!a.label) continue;
      const mid = a.coords[Math.floor(a.coords.length / 2)];
      const el = h('div.alt-label', { style: { background: a.color } }, a.label);
      el.addEventListener('click', (e) => { e.stopPropagation(); a.onClick?.(); });
      this.altMarkers.push(new maplibregl.Marker({ element: el }).setLngLat(mid).addTo(this.map));
    }
  }

  setHover(lonlat) {
    const src = this.map.getSource('hover');
    if (!src) return;
    src.setData({ type: 'FeatureCollection', features: lonlat ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lonlat } }] : [] });
  }

  setPoints(points, legsMode) {
    this.pointMarkers.forEach((m) => m.remove());
    let nightNo = 0;
    this.pointMarkers = points.map((p, i) => {
      const isStart = i === 0;
      const isEnd = i === points.length - 1 && points.length > 1;
      const night = !isStart && !isEnd && p.overnight;
      if (night) nightNo++;
      const label = isStart ? 'S' : isEnd ? (LANG === 'en' ? 'F' : 'Z') : night ? `${LANG === 'en' ? 'N' : 'Ü'}${nightNo}` : String(i);
      const el = h(`div.pt-marker${isStart ? '.start' : ''}${isEnd ? '.end' : ''}${night ? '.night' : ''}`,
        { title: p.name || (night ? $t('Übernachtung') : '') }, label);
      const fixed = legsMode?.[i - 1] === 'track' || legsMode?.[i] === 'track';
      const m = new maplibregl.Marker({ element: el, draggable: !fixed })
        .setLngLat([p.lon, p.lat])
        .addTo(this.map);
      el.addEventListener('click', (e) => { e.stopPropagation(); this.h.onPointClick?.(i, m); });
      m.on('dragend', () => {
        const ll = m.getLngLat();
        this.h.onPointDrag?.(i, ll);
      });
      return m;
    });
  }

  setPois(pois) {
    this.poiMarkers.forEach((m) => m.remove());
    this.poiMarkers = (pois || []).map((p) => {
      const el = h(`div.poi-marker.poi-${p.kind}`, { title: p.name || '' }, POI_ICON[p.kind] || '•');
      el.addEventListener('click', (e) => { e.stopPropagation(); this.h.onPoiClick?.(p); });
      return new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(this.map);
    });
  }

  popup(lngLat, content) {
    this.closePopup();
    this._popup = new maplibregl.Popup({ closeButton: true, maxWidth: '320px', offset: 14 })
      .setLngLat(lngLat).setDOMContent(content).addTo(this.map);
    return this._popup;
  }
  closePopup() { this._popup?.remove(); this._popup = null; }

  fitBbox([s, w, n, e], opts = {}) {
    this.map.fitBounds([[w, s], [e, n]], { padding: { top: 60, bottom: 40, left: 60, right: 60 }, maxZoom: 15, duration: 700, ...opts });
  }
  flyTo(lon, lat, zoom = 13) { this.map.flyTo({ center: [lon, lat], zoom, duration: 900 }); }
  resize() { this.map.resize(); }
}
