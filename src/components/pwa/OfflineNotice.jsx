import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiWifiOff, FiWifi } from 'react-icons/fi';
import '../../styles/Pwa.css';

/* Tells people plainly when they are offline. Nothing in the app is
   presented as working offline: hymns, audio, attendance, sign-in and admin
   actions all need the network. */
export default function OfflineNotice() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [backOnline, setBackOnline] = useState(false);

  useEffect(() => {
    const on = () => { setOnline(true); setBackOnline(true); };
    const off = () => { setOnline(false); setBackOnline(false); };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    if (!backOnline) return undefined;
    const t = setTimeout(() => setBackOnline(false), 3000);
    return () => clearTimeout(t);
  }, [backOnline]);

  const visible = !online || backOnline;

  return (
    <div className="pwa-offline-region" role="status" aria-live="polite">
      <AnimatePresence>
        {visible && (
          <motion.div
            key={online ? 'online' : 'offline'}
            className={`pwa-offline${online ? ' is-online' : ''}`}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
          >
            {online
              ? <><FiWifi aria-hidden="true" /> Back online</>
              : <><FiWifiOff aria-hidden="true" /> You are offline. Hymns, audio, attendance and admin need a connection.</>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
