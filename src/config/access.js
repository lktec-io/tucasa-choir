/*
  Access configuration (Netlify → Site configuration → Environment variables).

  VITE_ADMIN_EMAILS       Comma-separated admin login emails. Must match the
                          list in firestore.rules. While unset, any signed-in
                          account is treated as admin in the UI (legacy behaviour).
  VITE_SECURE_ATTENDANCE  "true" switches /attendance to the verified member
                          portal. Only takes effect when VITE_ADMIN_EMAILS is
                          also set, and must only be enabled AFTER the new
                          firestore.rules are published.

  These are UI conveniences. The real protection is firestore.rules.
*/

const ADMIN_EMAILS = (import.meta.env.VITE_ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

export const ADMIN_LIST_CONFIGURED = ADMIN_EMAILS.length > 0;

export const SECURE_ATTENDANCE =
  import.meta.env.VITE_SECURE_ATTENDANCE === 'true' && ADMIN_LIST_CONFIGURED;

export function isAdminUser(user) {
  if (!user) return false;
  if (!ADMIN_LIST_CONFIGURED) return true;
  return ADMIN_EMAILS.includes((user.email || '').toLowerCase());
}
