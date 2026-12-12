import { useEffect, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiDownload, FiX, FiShare, FiPlusSquare } from 'react-icons/fi';
import {
  subscribeInstall, getDeferredPrompt, hasInteracted, runInstallPrompt,
  isStandalone, isIOSSafari, isMarkedInstalled, dismissForThisVisit, isDismissedThisVisit,
} from '../../pwa/pwa';
import '../../styles/Pwa.css';

const DELAY_MS = 15000;   // never on first paint: wait, and for some interaction

/* Custom install card.
   Chromium: uses the saved beforeinstallprompt event, only after a click.
     That event only fires while the app is not installed.
   iOS Safari: no install API exists, so it explains Share > Add to Home Screen.
   Other browsers: shows nothing.
   "Not now" hides it until the page is reloaded or visited again. */
export default function InstallPrompt() {
  const deferred = useSyncExternalStore(subscribeInstall, getDeferredPrompt, () => null);
  const interacted = useSyncExternalStore(subscribeInstall, hasInteracted, () => false);
  const dismissed = useSyncExternalStore(subscribeInstall, isDismissedThisVisit, () => false);
  const [standalone] = useState(() => isStandalone());
  const [ios] = useState(() => isIOSSafari() && !isMarkedInstalled());
  const [timeUp, setTimeUp] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (standalone) return undefined;
    const t = setTimeout(() => setTimeUp(true), DELAY_MS);
    return () => clearTimeout(t);
  }, [standalone]);

  const mode = deferred ? 'native' : ios ? 'ios' : null;
  const show = !standalone && !dismissed && timeUp && interacted && mode !== null;

  const dismiss = () => dismissForThisVisit();

  const install = async () => {
    setBusy(true);
    try {
      // 'accepted' is remembered as installed in pwa.js; 'dismissed' (the
      // browser dialog was cancelled) only hides the card for this visit
      await runInstallPrompt();
    } catch (err) {
      console.error('[pwa] install prompt failed:', err?.name || 'error');
    } finally {
      setBusy(false);
      dismissForThisVisit();
    }
  };

  // Escape closes the card like "Not now"
  useEffect(() => {
    if (!show) return undefined;
    const onKey = e => { if (e.key === 'Escape') dismissForThisVisit(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.section
          className="pwa-install"
          role="dialog"
          aria-modal="false"
          aria-labelledby="pwa-install-title"
          aria-describedby="pwa-install-text"
          initial={{ opacity: 0, y: 32, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
        >
          <button type="button" className="pwa-install-close" onClick={dismiss} aria-label="Dismiss install suggestion">
            <FiX aria-hidden="true" />
          </button>
          <div className="pwa-install-head">
            <img className="pwa-install-logo" src="/icons/icon-192.png" alt="" width="52" height="52" />
            <div>
              <h2 id="pwa-install-title" className="pwa-install-title">Install TMC App</h2>
              <p id="pwa-install-text" className="pwa-install-text">
                Get quick access to TMC Choir. Install our app on your device for a smoother experience.
              </p>
            </div>
          </div>

          {mode === 'native' ? (
            <div className="pwa-install-actions">
              <button type="button" className="btn btn-secondary" onClick={dismiss}>Not now</button>
              <button type="button" className="btn btn-primary" onClick={install} disabled={busy}>
                {busy ? <><span className="spinner" /> Opening…</> : <><FiDownload aria-hidden="true" /> Install App</>}
              </button>
            </div>
          ) : (
            <>
              <ol className="pwa-ios-steps">
                <li>
                  <span className="pwa-ios-icon" aria-hidden="true"><FiShare /></span>
                  <span>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</span>
                </li>
                <li>
                  <span className="pwa-ios-icon" aria-hidden="true"><FiPlusSquare /></span>
                  <span>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</span>
                </li>
              </ol>
              <div className="pwa-install-actions">
                <button type="button" className="btn btn-primary" onClick={dismiss}>Got it</button>
              </div>
            </>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
