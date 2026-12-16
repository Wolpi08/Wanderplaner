// Garmin: Kurs-Datei (FIT) erzeugen, angeschlossene Uhr finden und die Datei hinüberkopieren.
import { Encoder, Profile } from '@garmin/fitsdk';
import { readdir, writeFile, mkdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { userInfo } from 'node:os';

const semi = (deg) => Math.round((deg * 2 ** 31) / 180);

// Erzeugt einen FIT-Kurs. Gipfel, Hütten, Wasser usw. werden als "Kurspunkte" eingetragen –
// die Uhr zeigt dann z. B. "Gipfel in 1,2 km" an.
export function buildFitCourse({ name, startTime, points, coursePoints, ascent, descent }) {
  if (!points?.length) throw new Error('Keine Route vorhanden');
  const enc = new Encoder();
  const t0 = Number(startTime) || Date.now();
  const at = (sec) => new Date(t0 + Math.max(0, Math.round(sec)) * 1000);
  const first = points[0];
  const last = points[points.length - 1];

  enc.onMesg(Profile.MesgNum.FILE_ID, {
    type: 'course', manufacturer: 'development', product: 1,
    serialNumber: Math.floor(Math.random() * 1e9), timeCreated: new Date(),
  });
  enc.onMesg(Profile.MesgNum.COURSE, { name: String(name || 'Tour').slice(0, 30), sport: 'hiking' });
  enc.onMesg(Profile.MesgNum.LAP, {
    messageIndex: 0,
    timestamp: at(0), startTime: at(0),
    startPositionLat: semi(first.lat), startPositionLong: semi(first.lon),
    endPositionLat: semi(last.lat), endPositionLong: semi(last.lon),
    totalElapsedTime: last.t, totalTimerTime: last.t, totalDistance: last.d,
    totalAscent: Math.round(ascent || 0), totalDescent: Math.round(descent || 0),
  });
  enc.onMesg(Profile.MesgNum.EVENT, { timestamp: at(0), event: 'timer', eventType: 'start', eventGroup: 0 });
  let prevT = 0;
  for (const p of points) {
    const t = Math.max(prevT, p.t);
    prevT = t;
    const rec = { timestamp: at(t), positionLat: semi(p.lat), positionLong: semi(p.lon), distance: p.d };
    if (Number.isFinite(p.ele)) rec.altitude = p.ele;
    enc.onMesg(Profile.MesgNum.RECORD, rec);
  }
  (coursePoints || []).forEach((cp, i) => {
    enc.onMesg(Profile.MesgNum.COURSE_POINT, {
      messageIndex: i, timestamp: at(cp.t),
      positionLat: semi(cp.lat), positionLong: semi(cp.lon),
      distance: cp.d, type: cp.type || 'generic', name: String(cp.name || '').slice(0, 15),
    });
  });
  enc.onMesg(Profile.MesgNum.EVENT, { timestamp: at(last.t), event: 'timer', eventType: 'stopAll', eventGroup: 0 });
  return enc.close();
}

async function isDir(p) { try { return (await stat(p)).isDirectory(); } catch { return false; } }
async function list(p) { try { return await readdir(p); } catch { return []; } }
async function findChild(dir, nameLower) {
  for (const e of await list(dir)) if (e.toLowerCase() === nameLower && await isDir(join(dir, e))) return join(dir, e);
  return null;
}

// Sucht angeschlossene Garmin-Geräte.
// Neuere Uhren erscheinen per MTP (unter /run/user/<id>/gvfs), ältere als USB-Laufwerk (/media/<name>).
export async function detectGarmin() {
  const found = [];
  const uid = process.getuid ? process.getuid() : 1000;
  const user = userInfo().username;
  const gvfs = `/run/user/${uid}/gvfs`;
  for (const m of await list(gvfs)) {
    if (!m.startsWith('mtp:')) continue;
    const dev = join(gvfs, m);
    const storages = [dev, ...(await list(dev)).map((s) => join(dev, s))];
    for (const st of storages) {
      const g = await findChild(st, 'garmin');
      if (!g) continue;
      const nf = (await findChild(g, 'newfiles')) || join(g, 'NewFiles');
      const label = decodeURIComponent(m.replace(/^mtp:host=/, '')).replace(/_/g, ' ');
      found.push({ label: `${label} (USB/MTP)`, path: nf });
      break;
    }
  }
  for (const root of [`/media/${user}`, `/run/media/${user}`, '/media']) {
    for (const vol of await list(root)) {
      const v = join(root, vol);
      const g = await findChild(v, 'garmin');
      if (!g) continue;
      const nf = (await findChild(g, 'newfiles')) || join(g, 'NewFiles');
      if (!found.some((f) => f.path === nf)) found.push({ label: `${vol} (USB-Laufwerk)`, path: nf });
    }
  }
  return found;
}

export async function copyToGarmin({ dir, fileName, data }) {
  const devices = await detectGarmin();
  if (!devices.some((d) => d.path === dir)) throw new Error('Gerät nicht mehr gefunden – ist die Uhr noch angeschlossen?');
  await mkdir(dir, { recursive: true }).catch(() => {});
  const target = join(dir, fileName);
  // Uhren über MTP können vorhandene Dateien nicht überschreiben: alte Fassung erst löschen
  await unlink(target).catch(() => {});
  await writeFile(target, Buffer.from(data));
  return { ok: true, path: target };
}

// ------------------------------------------------------------------ Aufzeichnungen (Aktivitäten) lesen
import { Decoder, Stream } from '@garmin/fitsdk';
import { readFile as readFileFs } from 'node:fs/promises';
import { basename as baseName } from 'node:path';

const deg = (semi) => (semi * 180) / 2 ** 31;

// Liest eine FIT-Datei (Aktivität oder Kurs) und gibt Punkte mit Zeit und Höhe zurück
export function parseFit(buf, name) {
  const dec = new Decoder(Stream.fromByteArray(new Uint8Array(buf)));
  if (!dec.isFIT()) throw new Error('keine FIT-Datei');
  const { messages } = dec.read();
  const recs = messages.recordMesgs || [];
  const pts = [];
  let lastT = -Infinity;
  for (const r of recs) {
    if (r.positionLat == null || r.positionLong == null) continue;
    const t = r.timestamp instanceof Date ? r.timestamp.getTime() : null;
    if (t != null && t - lastT < 3000) continue; // höchstens alle 3 s ein Punkt
    if (t != null) lastT = t;
    const ele = r.enhancedAltitude ?? r.altitude;
    pts.push([deg(r.positionLong), deg(r.positionLat), Number.isFinite(ele) ? Math.round(ele * 10) / 10 : null, t]);
  }
  const ses = (messages.sessionMesgs || [])[0] || {};
  const course = (messages.courseMesgs || [])[0];
  const fileType = (messages.fileIdMesgs || [])[0]?.type;
  return {
    name: course?.name || name,
    kind: fileType === 'course' ? 'course' : 'activity',
    sport: ses.sport || course?.sport || null,
    subSport: ses.subSport || null,
    start: pts.find((p) => p[3] != null)?.[3] ?? null,
    elapsedS: ses.totalElapsedTime ?? null,
    timerS: ses.totalTimerTime ?? null,
    points: pts,
  };
}

export async function readTrackFile(path) {
  const name = baseName(path).replace(/\.(fit|gpx)$/i, '');
  if (/\.fit$/i.test(path)) return { file: baseName(path), ...parseFit(await readFileFs(path), name) };
  return { file: baseName(path), name, kind: 'gpx', text: await readFileFs(path, 'utf8') };
}

// Neueste Aktivitäten von der angeschlossenen Uhr (Ordner GARMIN/Activity)
export async function deviceActivities({ known = [], limit = 25 } = {}) {
  const devices = await detectGarmin();
  const out = [];
  for (const dev of devices) {
    const garminDir = join(dev.path, '..');
    const act = await findChild(garminDir, 'activity');
    if (!act) continue;
    const files = (await list(act)).filter((f) => /\.fit$/i.test(f)).sort().reverse();
    for (const f of files) {
      if (out.length >= limit) break;
      if (known.includes(f)) continue;
      try {
        const parsed = parseFit(await readFileFs(join(act, f)), f.replace(/\.fit$/i, ''));
        out.push({ file: f, device: dev.label, ...parsed });
      } catch { /* defekte Datei überspringen */ }
    }
  }
  return { devices: devices.length, activities: out };
}
