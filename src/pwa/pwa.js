/* PWA plumbing: service-worker registration and the install event.

   `beforeinstallprompt` can fire before React has mounted, so it is captured
   here, at import time, and handed to the InstallPrompt component later. */

let deferredPrompt = null;
let interacted = false;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

/* When the install card may appear.

   "Not now" hides it for this page visit only: it is kept in memory, so a
   refresh or a later visit offers it again. Nothing about a dismissal is
   saved. Only a real installation is remembered (localStorage), detected
   from the `appinstalled` event, an accepted install prompt, or the app
   being opened in standalone mode. Dismissing is never treated as
   installing. (Declared before the listeners below, which use it.) */
const STORE_KEY = 'tmc.installPrompt';
let dismissedThisVisit = false;

function readStore() {
  try { return JSON.parse(window.localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function writeStore(value) {
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export function markInstalled() {
  // Older versions also saved dismissals here; those are dropped
  writeStore({ installed: true });
}

function clearInstalled() {
  if (readStore().installed) writeStore({});
}

export function isMarkedInstalled() {
  return readStore().installed === true;
}

export function dismissForThisVisit() {
  dismissedThisVisit = true;
  notify();
}

export function isDismissedThisVisit() {
  return dismissedThisVisit;
}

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
    // The browser offers installation only when the app is NOT installed, so
    // an "installed" note left from an app that was later removed is cleared
    clearInstalled();
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    markInstalled();
    notify();
  });

  // Opened as the installed app: remember it for this browser
  if (isStandalone()) markInstalled();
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
