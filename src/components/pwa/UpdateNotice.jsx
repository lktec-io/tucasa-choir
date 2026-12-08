import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiRefreshCw, FiX } from 'react-icons/fi';
import { UPDATE_EVENT } from '../../pwa/pwa';
import '../../styles/Pwa.css';

/* Offers a reload after a new version has been deployed, so admins and
   members are never left running an outdated build in an open tab or an
   installed app. Nothing reloads without the user choosing to. */
export default function UpdateNotice() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onUpdate = () => setReady(true);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, []);

  return (
    <div className="pwa-update-region">
    <AnimatePresence>
      {ready && (
        <motion.div
          className="pwa-update"
          role="status"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.22 }}
        >
          <span className="pwa-update-text">A new version of TMC App is ready.</span>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => window.location.reload()}>
            <FiRefreshCw aria-hidden="true" /> Reload
          </button>
          <button type="button" className="pwa-update-close" onClick={() => setReady(false)} aria-label="Dismiss update notice">
            <FiX aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
    </div>
  );
}
