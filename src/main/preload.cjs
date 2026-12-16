// Brücke zwischen Oberfläche und Hauptprozess: nur diese Kanäle sind erlaubt.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = new Set([
  'route:leg', 'weather:forecast', 'weather:days', 'weather:climate', 'pois:query', 'geo:search',
  'tours:list', 'tours:load', 'tours:save', 'tours:delete',
  'gear:load', 'gear:save', 'settings:load', 'settings:save',
  'export:fit', 'garmin:detect', 'garmin:copy',
  'file:save', 'file:openGpx', 'print:pdf', 'shell:open', 'app:info',
  'avalanche:get', 'activities:load', 'activities:save', 'activities:device', 'activities:files',
]);

contextBridge.exposeInMainWorld('wp', {
  call(channel, arg) {
    if (!CHANNELS.has(channel)) return Promise.resolve({ ok: false, error: `Unbekannter Kanal ${channel}` });
    return ipcRenderer.invoke(channel, arg);
  },
});
