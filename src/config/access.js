/*
  Access configuration.

  ADMIN_UIDS mirrors the isAdmin() list in firestore.rules. The rules are the
  real protection: they decide what an account can read or change. This list
  only decides which screens the app shows, so a signed-in member never sees
  the admin dashboard. firestore-tests/rules.test.mjs fails if the two lists
  ever differ. Add or remove an admin in BOTH places (Firebase console:
  Authentication → Users → "User UID").

  The member attendance portal is available by default. Set the Netlify
  environment variable VITE_SECURE_ATTENDANCE=false to switch it off (for
  example during maintenance); /attendance then explains that sign-in is
  temporarily unavailable.
*/

export const ADMIN_UIDS = [
  'A1JjK1SMT2e2dmkG6cq6HB2PzRQ2',
];

export const SECURE_ATTENDANCE = import.meta.env.VITE_SECURE_ATTENDANCE !== 'false';

export function isAdminUser(user) {
  return Boolean(user && ADMIN_UIDS.includes(user.uid));
}
