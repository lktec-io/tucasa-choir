/* PWA plumbing: service-worker registration and the install event.

   `beforeinstallprompt` can fire before React has mounted, so it is captured
   here, at import time, and handed to the InstallPrompt component later. */

let deferredPrompt = null;
let interacted = false;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

if (typeof window !== 'undefined') {
  // Remember the first real interaction from page start, so a tap made
  // before React mounted still counts.
  const markInteraction = () => {
    if (interacted) return;
    interacted = true;
    notify();
  };
  ['pointerdown', 'keydown', 'scroll'].forEach(type =>
    window.addEventListener(type, markInteraction, { once: true, passive: true, capture: true }));

  window.addEventListener('beforeinstallprompt', event => {
    // Keep the browser's own mini-infobar from appearing; our prompt asks later
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    markInstalled();
    notify();
  });
}

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getDeferredPrompt() {
  return deferredPrompt;
}

export function hasInteracted() {
  return interacted;
}

// A saved prompt can be used only once
export async function runInstallPrompt() {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  deferredPrompt = null;
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') markInstalled();
  return outcome;
}

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: minimal-ui)').matches
    || window.navigator.standalone === true;
}

export function isIOS() {
  const ua = window.navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua)
    || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
}

// iOS Safari itself (other iOS browsers have different menus)
export function isIOSSafari() {
  const ua = window.navigator.userAgent;
  return isIOS() && /safari/i.test(ua) && !/crios|fxios|edgios|opios|gsa\/|instagram|fban|fbav/i.test(ua);
}

/* Prompt frequency: after a dismissal wait 7 days, after the second 30 days,
   after the third never ask again. Installing stops it for good. */
const STORE_KEY = 'tmc.installPrompt';
const WAIT_DAYS = [7, 30];

function readStore() {
  try { return JSON.parse(window.localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function writeStore(value) {
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export function markInstalled() {
  writeStore({ ...readStore(), installed: true });
}

export function markDismissed() {
  const s = readStore();
  writeStore({ ...s, dismissals: (s.dismissals || 0) + 1, dismissedAt: Date.now() });
}

export function promptAllowed() {
  const s = readStore();
  if (s.installed) return false;
  const n = s.dismissals || 0;
  if (n === 0) return true;
  if (n > WAIT_DAYS.length) return false;
  return Date.now() - (s.dismissedAt || 0) > WAIT_DAYS[n - 1] * 86400000;
}

/* A new deploy installs a new worker, which takes over at once. The page
   that is already open still runs the previous JavaScript, so tell it a
   newer version is ready (UpdateNotice offers a reload). Not fired on the
   very first install, when there was no previous version. */
export const UPDATE_EVENT = 'tmc:update-ready';

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) window.dispatchEvent(new Event(UPDATE_EVENT));
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(registration => {
        // Installed apps can stay open for days: look for a new version
        // whenever the app comes back to the foreground.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        });
      })
      .catch(err => console.error('[pwa] service worker registration failed:', err?.name || 'error'));
  });
}
