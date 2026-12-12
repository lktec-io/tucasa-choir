/* Who may use the admin area: Firebase Authentication UIDs.

   This list mirrors isAdmin() in firestore.rules; a rules test fails if the
   two ever differ. The rules are the real protection: this copy only decides
   which screens to show. Email addresses and environment variables never
   grant admin access. */
export const ADMIN_UIDS = [
  'A1JjK1SMT2e2dmkG6cq6HB2PzRQ2',
];

/* The public My Attendance name lookup is on by default. Set
   VITE_ATTENDANCE_PORTAL=false in Netlify to pause it for maintenance. */
export const ATTENDANCE_PORTAL = import.meta.env.VITE_ATTENDANCE_PORTAL !== 'false';

export function isAdminUser(user) {
  return Boolean(user && ADMIN_UIDS.includes(user.uid));
}
