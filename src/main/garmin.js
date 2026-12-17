// Garmin: Kurs-Datei (FIT) erzeugen und Aufzeichnungen (FIT, GPX, ZIP aus Garmin Connect) lesen.
// Auf die Uhr kommen die Dateien über Garmin Connect – das funktioniert auf Windows, Mac und Linux gleich.
import { Encoder, Profile, Decoder, Stream } from '@garmin/fitsdk';
import { readFile as readFileFs } from 'node:fs/promises';
import { basename as baseName } from 'node:path';
import { unzip } from './zip.js';
import { tm } from './lang.js';

const semi = (deg) => Math.round((deg * 2 ** 31) / 180);

// Erzeugt einen FIT-Kurs. Gipfel, Hütten, Wasser usw. werden als "Kurspunkte" eingetragen –
// die Uhr zeigt dann z. B. "Gipfel in 1,2 km" an.
export function buildFitCourse({ name, startTime, points, coursePoints, ascent, descent }) {
  if (!points?.length) throw new Error(tm('Keine Route vorhanden'));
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

// ------------------------------------------------------------------ Aufzeichnungen (Aktivitäten) lesen
const deg = (semi) => (semi * 180) / 2 ** 31;

// Liest eine FIT-Datei (Aktivität oder Kurs) und gibt Punkte mit Zeit und Höhe zurück
export function parseFit(buf, name) {
  const dec = new Decoder(Stream.fromByteArray(new Uint8Array(buf)));
  if (!dec.isFIT()) throw new Error(tm('keine FIT-Datei'));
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

function parseOne(fileName, buf) {
  const name = fileName.replace(/^.*[\\/]/, '').replace(/\.(fit|gpx)$/i, '');
  if (/\.fit$/i.test(fileName)) return { file: fileName.replace(/^.*[\\/]/, ''), ...parseFit(buf, name) };
  return { file: fileName.replace(/^.*[\\/]/, ''), name, kind: 'gpx', text: buf.toString('utf8') };
}

// Liest eine Datei; eine ZIP (z. B. "Original exportieren" in Garmin Connect) kann mehrere Tracks enthalten
export async function readTrackFiles(path) {
  const buf = await readFileFs(path);
  if (/\.zip$/i.test(path)) {
    const files = unzip(buf, (n) => /\.(fit|gpx)$/i.test(n));
    if (!files.length) throw new Error(tm('In der ZIP-Datei ist keine .fit- oder .gpx-Datei.'));
    return files.map((f) => {
      try { return parseOne(f.name, f.data); } catch (e) { return { file: f.name, error: e.message }; }
    });
  }
  return [parseOne(baseName(path), buf)];
}
