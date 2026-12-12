/* Departmental work plans (Mipango Kazi). Collection: workPlans.

   One document per activity, so each year and each leadership keeps its own
   records and a new year never overwrites an old one:
     department   'kiroho' | 'nidhamu' | 'walimu'
     leadership   e.g. "Uongozi 2025–2026" (free text, suggested from earlier plans)
     year         number, e.g. 2026
     title, description, objectives, responsible, notes
     startDate, endDate   'YYYY-MM-DD' or '' (planned implementation period)
     status       'planned' | 'ongoing' | 'completed' | 'deferred'
     createdAt, updatedAt, createdBy, updatedBy (admin uid)
   Admins only: firestore.rules gives no public access. */

export const DEPARTMENTS = [
  { key: 'kiroho',  label: 'Idara ya Mambo ya Kiroho', short: 'Mambo ya Kiroho' },
  { key: 'nidhamu', label: 'Idara ya Nidhamu',         short: 'Nidhamu' },
  { key: 'walimu',  label: 'Idara ya Walimu',          short: 'Walimu' },
];

export const PLAN_STATUSES = [
  { key: 'planned',   label: 'Planned',   sw: 'Imepangwa',    tone: 'info' },
  { key: 'ongoing',   label: 'Ongoing',   sw: 'Inaendelea',   tone: 'warning' },
  { key: 'completed', label: 'Completed', sw: 'Imekamilika',  tone: 'success' },
  { key: 'deferred',  label: 'Deferred',  sw: 'Imeahirishwa', tone: 'danger' },
];

export const departmentLabel = key => DEPARTMENTS.find(d => d.key === key)?.label || key || '—';
export const statusInfo = key => PLAN_STATUSES.find(s => s.key === key) || { key, label: key || '—', sw: '', tone: '' };

export function formatPlanDate(d) {
  if (!d) return '';
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function planPeriod(p) {
  if (p.startDate && p.endDate && p.startDate !== p.endDate) return `${formatPlanDate(p.startDate)} – ${formatPlanDate(p.endDate)}`;
  return formatPlanDate(p.startDate || p.endDate) || 'Date not set';
}
