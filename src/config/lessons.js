/* Music teaching videos ("Masomo ya Muziki").
   Collection: teachingVideos. Public pages read published lessons only;
   firestore.rules enforces that, admins see and manage everything. */

export const LESSON_CATEGORIES = [
  'Reading music notes',
  'Rhythm and timing',
  'Pitch and intervals',
  'Voice technique',
  'Breathing and posture',
  'Sight-singing',
  'Other',
];

export function formatDuration(seconds) {
  const s = Math.round(Number(seconds) || 0);
  if (!s) return '';
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function lessonDate(video) {
  const ts = video.publishedAt || video.createdAt;
  const d = ts?.toDate ? ts.toDate() : null;
  return d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

// Newest first; documents still waiting for their server timestamp go first
export function byNewest(a, b) {
  const t = v => (v.publishedAt || v.createdAt)?.seconds ?? Number.MAX_SAFE_INTEGER;
  return t(b) - t(a);
}
