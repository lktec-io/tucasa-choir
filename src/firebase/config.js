import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getStorage } from 'firebase/storage';

// Local testing only: VITE_USE_EMULATORS=true points the app at the Firebase
// emulators under a "demo-" project, which cannot reach production at all.
// Never set it in Netlify.
const USE_EMULATORS = import.meta.env.DEV || import.meta.env.MODE === 'emulator'
  ? import.meta.env.VITE_USE_EMULATORS === 'true'
  : false;

const firebaseConfig = USE_EMULATORS ? {
  apiKey: 'demo-key',
  authDomain: 'localhost',
  projectId: 'demo-tucasa',
} : {
  apiKey: "AIzaSyCs3M2RIeJvKzIxch8S0gMA4k6YZmjUEz4",
  authDomain: "tucasa-hyms.firebaseapp.com",
  projectId: "tucasa-hyms",
  storageBucket: "tucasa-hyms.firebasestorage.app",
  messagingSenderId: "490011433212",
  appId: "1:490011433212:web:f8cf715ac679a869d95f79"
};

const app = initializeApp(firebaseConfig);

export const db      = getFirestore(app);
export const auth    = getAuth(app);
export const storage = getStorage(app);

if (USE_EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export default app;
