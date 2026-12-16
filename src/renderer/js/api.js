// Aufrufe an den Hauptprozess. Wirft bei Fehlern eine verständliche Meldung.
export async function call(channel, arg) {
  const res = await window.wp.call(channel, arg);
  if (!res?.ok) throw new Error(res?.error || 'Unbekannter Fehler');
  return res.data;
}
export const tileUrl = (layer) => `${location.origin}/_tiles/${layer}/{z}/{x}/{y}`;
export const onEvent = (event, cb) => window.wp.on(event, cb);
