import { net } from 'electron';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Version und Projektadresse aus package.json – damit sich die App bei den Datendiensten korrekt ausweist
let pkg = {};
try { pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json'), 'utf8')); } catch { /* Standardwerte */ }
export const APP_VERSION = pkg.version || '0.0.0';
export const PROJECT_URL = pkg.homepage && !/\.local\b/.test(pkg.homepage) ? pkg.homepage : 'https://github.com/';
export const USER_AGENT = `Wanderplaner/${APP_VERSION} (+${PROJECT_URL})`;

// Begrenzt, wie viele Anfragen gleichzeitig an einen Dienst gehen.
export class Limiter {
  constructor(max) { this.max = max; this.active = 0; this.queue = []; }
  run(fn) {
    return new Promise((resolve, reject) => {
      const task = async () => {
        this.active++;
        try { resolve(await fn()); } catch (e) { reject(e); } finally {
          this.active--;
          const next = this.queue.shift();
          if (next) next();
        }
      };
      if (this.active < this.max) task(); else this.queue.push(task);
    });
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchWithTimeout(url, opts = {}, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await net.fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, ...(opts.headers || {}) },
    });
  } finally {
    clearTimeout(t);
  }
}

export async function fetchJson(url, opts = {}, timeoutMs = 30000) {
  const res = await fetchWithTimeout(url, opts, timeoutMs);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch {
    throw new Error(text.trim().slice(0, 200) || `HTTP ${res.status}`);
  }
  if (!res.ok || data?.error) throw new Error(data?.reason || data?.message || `HTTP ${res.status}`);
  return data;
}
