// Brücke zwischen Oberfläche und Hauptprozess: nur diese Kanäle sind erlaubt.
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = new Set([
  'route:leg', 'weather:forecast', 'weather:days', 'weather:climate', 'pois:query', 'geo:search',
  'tours:list', 'tours:load', 'tours:save', 'tours:delete',
  'gear:load', 'gear:save', 'settings:load', 'settings:save',
  'export:fit', 'file:saveMany', 'shell:showItem', 'app:setLang', 'app:relaunch',
  'file:save', 'file:openGpx', 'print:pdf', 'shell:open', 'app:info',
  'avalanche:get', 'activities:load', 'activities:save', 'activities:files',
  'dgm1:profile', 'dgm1:slopeTile', 'offline:prefetch', 'backup:export', 'backup:read', 'backup:apply',
  'cache:info', 'cache:clear',
]);

const EVENTS = new Set(['offline:progress', 'dgm1:progress']);

contextBridge.exposeInMainWorld('wp', {
  on(event, cb) {
    if (!EVENTS.has(event)) return () => {};
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on(event, fn);
    return () => ipcRenderer.removeListener(event, fn);
  },
  call(channel, arg) {
    if (!CHANNELS.has(channel)) return Promise.resolve({ ok: false, error: `Unbekannter Kanal ${channel}` });
    return ipcRenderer.invoke(channel, arg);
  },
});
