import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { byNewest } from '../config/lessons';

/* Published teaching videos for the public website. The query asks for
   published lessons only, which is also all the security rules allow a
   visitor to read. Sorted in the browser, so no composite index is needed. */
export function usePublishedVideos() {
  const [state, setState] = useState({ videos: [], loading: true, failed: false });

  useEffect(() => {
    const q = query(collection(db, 'teachingVideos'), where('published', '==', true));
    return onSnapshot(q,
      snap => setState({ videos: snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest), loading: false, failed: false }),
      err => {
        console.error('[lessons] load failed:', err?.code || 'error');
        setState({ videos: [], loading: false, failed: true });
      });
  }, []);

  return state;
}
