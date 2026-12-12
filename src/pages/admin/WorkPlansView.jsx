import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { toast } from 'react-hot-toast';
import {
  FiClipboard, FiPlus, FiEdit3, FiTrash2, FiSearch, FiX, FiCalendar, FiUser,
  FiCheckCircle, FiClock, FiAlertCircle, FiTarget, FiChevronDown, FiFlag, FiPauseCircle,
} from 'react-icons/fi';
import { db } from '../../firebase/config';
import FormModal, { Field } from '../../components/FormModal';
import { invalidProps } from '../../utils/forms';
import { Loader } from '../../components/Loader';
import { useConfirm } from '../../hooks/useConfirm';
import {
  DEPARTMENTS, PLAN_STATUSES, departmentLabel, statusInfo, planPeriod,
} from '../../config/workPlans';
import '../../styles/WorkPlans.css';

const THIS_YEAR = new Date().getFullYear();
const STATUS_ICONS = { planned: FiFlag, ongoing: FiClock, completed: FiCheckCircle, deferred: FiPauseCircle };

function emptyPlan(defaults = {}) {
  return {
    department: defaults.department || '',
    leadership: defaults.leadership || '',
    year: String(defaults.year || THIS_YEAR),
    title: '', description: '', objectives: '',
    startDate: '', endDate: '', responsible: '',
    status: 'planned', notes: '',
  };
}

function validatePlan(f) {
  const e = {};
  if (!DEPARTMENTS.some(d => d.key === f.department)) e.department = 'Choose the department.';
  const y = Number(f.year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) e.year = 'Enter a year between 2000 and 2100.';
  if (!f.title.trim()) e.title = 'Enter the activity or plan title.';
  else if (f.title.trim().length > 160) e.title = 'Keep the title under 160 characters.';
  if (!f.description.trim()) e.description = 'Describe the activity.';
  if (!PLAN_STATUSES.some(s => s.key === f.status)) e.status = 'Choose a status.';
  if (f.startDate && f.endDate && f.endDate < f.startDate) e.endDate = 'The end date is before the start date.';
  return e;
}

function PlanFormModal({ plan, defaults, leaderships, user, onClose }) {
  const editing = Boolean(plan);
  const [form, setForm] = useState(() => plan ? {
    department: plan.department || '', leadership: plan.leadership || '', year: String(plan.year || THIS_YEAR),
    title: plan.title || '', description: plan.description || '', objectives: plan.objectives || '',
    startDate: plan.startDate || '', endDate: plan.endDate || '', responsible: plan.responsible || '',
    status: plan.status || 'planned', notes: plan.notes || '',
  } : emptyPlan(defaults));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = k => e => { setForm(p => ({ ...p, [k]: e.target.value })); setErrors(p => ({ ...p, [k]: undefined })); };

  const save = async () => {
    const found = validatePlan(form);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`plan-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    const data = {
      department: form.department,
      leadership: form.leadership.trim(),
      year: Number(form.year),
      title: form.title.trim(),
      description: form.description.trim(),
      objectives: form.objectives.trim(),
      startDate: form.startDate,
      endDate: form.endDate,
      responsible: form.responsible.trim(),
      status: form.status,
      notes: form.notes.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: user?.uid || null,
    };
    try {
      if (editing) {
        await updateDoc(doc(db, 'workPlans', plan.id), data);
        toast.success('Work plan updated.');
      } else {
        await addDoc(collection(db, 'workPlans'), { ...data, createdAt: serverTimestamp(), createdBy: user?.uid || null });
        toast.success('Work plan added.');
      }
      onClose();
    } catch (err) {
      console.error('[workplans] save failed:', err?.code || 'error');
      toast.error(err?.code === 'permission-denied'
        ? 'Permission denied. Publish the latest firestore.rules, then try again.'
        : 'The work plan could not be saved. Please try again.');
      setSaving(false);
    }
  };

  const cls = (k, base) => `${base}${errors[k] ? ' is-invalid' : ''}`;

  return (
    <FormModal
      wide
      title={editing ? 'Edit work plan' : 'New work plan'}
      subtitle={editing ? plan.title : 'Mpango kazi wa idara'}
      onClose={onClose}
      onSubmit={save}
      busy={saving}
      submitLabel={editing ? 'Save changes' : 'Add work plan'}
      submitIcon={editing ? <FiCheckCircle /> : <FiPlus />}
    >
      <div className="form-row">
        <Field id="plan-department" label="Department (Idara)" required error={errors.department}>
          <select id="plan-department" className={cls('department', 'form-select')} value={form.department} onChange={set('department')} {...invalidProps('plan-department', errors.department)}>
            <option value="">Choose department</option>
            {DEPARTMENTS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select>
        </Field>
        <Field id="plan-year" label="Year (Mwaka)" required error={errors.year}>
          <input id="plan-year" type="number" inputMode="numeric" min="2000" max="2100" className={cls('year', 'form-input num')}
            value={form.year} onChange={set('year')} {...invalidProps('plan-year', errors.year)} />
        </Field>
      </div>
      <Field id="plan-leadership" label="Leadership / administration (Uongozi)" hint="For example Uongozi 2025–2026. Earlier entries are suggested.">
        <input id="plan-leadership" className="form-input" list="plan-leadership-list" placeholder="e.g. Uongozi 2025–2026"
          value={form.leadership} onChange={set('leadership')} />
        <datalist id="plan-leadership-list">
          {leaderships.map(l => <option key={l} value={l} />)}
        </datalist>
      </Field>
      <Field id="plan-title" label="Activity / plan title" required error={errors.title}>
        <input id="plan-title" className={cls('title', 'form-input')} placeholder="e.g. Quarterly prayer and fasting week"
          value={form.title} onChange={set('title')} {...invalidProps('plan-title', errors.title)} />
      </Field>
      <Field id="plan-description" label="Detailed description (Maelezo)" required error={errors.description}>
        <textarea id="plan-description" className={cls('description', 'form-textarea')} rows={4}
          value={form.description} onChange={set('description')} {...invalidProps('plan-description', errors.description)} />
      </Field>
      <Field id="plan-objectives" label="Objectives / expected outcomes (Malengo)">
        <textarea id="plan-objectives" className="form-textarea" rows={3} placeholder="What the activity should achieve"
          value={form.objectives} onChange={set('objectives')} />
      </Field>
      <div className="form-row">
        <Field id="plan-startDate" label="Planned start">
          <input id="plan-startDate" type="date" className="form-input num" value={form.startDate} onChange={set('startDate')} />
        </Field>
        <Field id="plan-endDate" label="Planned end" error={errors.endDate}>
          <input id="plan-endDate" type="date" className={cls('endDate', 'form-input num')} min={form.startDate || undefined}
            value={form.endDate} onChange={set('endDate')} {...invalidProps('plan-endDate', errors.endDate)} />
        </Field>
      </div>
      <div className="form-row">
        <Field id="plan-responsible" label="Responsible person (Mhusika)">
          <div className="form-input-wrap">
            <FiUser className="form-input-icon" />
            <input id="plan-responsible" className="form-input with-icon" placeholder="Leader in charge"
              value={form.responsible} onChange={set('responsible')} />
          </div>
        </Field>
        <Field id="plan-status" label="Status (Hali)" required error={errors.status}>
          <select id="plan-status" className={cls('status', 'form-select')} value={form.status} onChange={set('status')}>
            {PLAN_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label} · {s.sw}</option>)}
          </select>
        </Field>
      </div>
      <Field id="plan-notes" label="Additional notes (Maelezo ya ziada)">
        <textarea id="plan-notes" className="form-textarea" rows={2} value={form.notes} onChange={set('notes')} />
      </Field>
    </FormModal>
  );
}

function PlanCard({ plan, onEdit, onDelete, deleting }) {
  const [open, setOpen] = useState(false);
  const s = statusInfo(plan.status);
  const Icon = STATUS_ICONS[plan.status] || FiFlag;
  const hasMore = Boolean(plan.objectives || plan.notes || (plan.description || '').length > 180);
  const ts = v => v?.toDate ? v.toDate().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  return (
    <li className={`wp-card status-${plan.status}`}>
      <div className="wp-card-top">
        <span className={`badge badge-${s.tone}`}><Icon aria-hidden="true" /> {s.label} <span className="wp-sw">· {s.sw}</span></span>
        <span className="wp-year num">{plan.year}</span>
      </div>
      <h3 className="wp-title">{plan.title}</h3>
      <ul className="wp-facts">
        <li><FiCalendar aria-hidden="true" /> <span className="num">{planPeriod(plan)}</span></li>
        {plan.responsible && <li><FiUser aria-hidden="true" /> {plan.responsible}</li>}
        {plan.leadership && <li><FiFlag aria-hidden="true" /> {plan.leadership}</li>}
      </ul>
      <p className={`wp-desc${open ? '' : ' clamped'}`}>{plan.description}</p>
      {open && (
        <dl className="wp-more">
          {plan.objectives && <div><dt><FiTarget aria-hidden="true" /> Objectives</dt><dd>{plan.objectives}</dd></div>}
          {plan.notes && <div><dt>Notes</dt><dd>{plan.notes}</dd></div>}
          <div className="wp-stamps"><dt className="visually-hidden">Record dates</dt>
            <dd>Created {ts(plan.createdAt) || '—'}{plan.updatedAt ? ` · Updated ${ts(plan.updatedAt)}` : ''}</dd></div>
        </dl>
      )}
      <div className="wp-card-actions">
        {hasMore || !open ? (
          <button type="button" className="btn btn-tertiary btn-sm" onClick={() => setOpen(v => !v)} aria-expanded={open}>
            <FiChevronDown className={open ? 'wp-rot' : ''} aria-hidden="true" /> {open ? 'Less' : 'Details'}
          </button>
        ) : <span />}
        <span className="wp-card-buttons">
          <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => onEdit(plan)} title="Edit" aria-label={`Edit ${plan.title}`}><FiEdit3 /></button>
          <button type="button" className="btn btn-danger btn-icon btn-sm" onClick={() => onDelete(plan)} disabled={deleting} title="Delete" aria-label={`Delete ${plan.title}`}>
            {deleting ? <span className="spinner" /> : <FiTrash2 />}
          </button>
        </span>
      </div>
    </li>
  );
}

export default function WorkPlansView({ user }) {
  const [confirm, confirmDialog] = useConfirm();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(undefined);   // undefined closed, null new
  const [deletingId, setDeletingId] = useState(null);
  const [dept, setDept] = useState('');
  const [year, setYear] = useState('');
  const [leadership, setLeadership] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'workPlans'), orderBy('createdAt', 'desc'));
    return onSnapshot(q,
      snap => { setPlans(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); setFailed(false); },
      err => { console.error('[workplans] load failed:', err?.code || 'error'); setFailed(true); setLoading(false); });
  }, []);

  const years = useMemo(() => [...new Set(plans.map(p => p.year).filter(Boolean))].sort((a, b) => b - a), [plans]);
  const leaderships = useMemo(() => [...new Set(plans.map(p => p.leadership).filter(Boolean))].sort(), [plans]);

  const term = search.trim().toLowerCase();
  // Every filter except the department, so the department tabs show counts
  const base = plans.filter(p =>
    (!year || String(p.year) === year) &&
    (!leadership || p.leadership === leadership) &&
    (!status || p.status === status) &&
    (!term || [p.title, p.description, p.objectives, p.responsible, p.notes, p.leadership]
      .some(v => (v || '').toLowerCase().includes(term))));
  const shown = (dept ? base.filter(p => p.department === dept) : base)
    .slice()
    .sort((a, b) => (b.year || 0) - (a.year || 0)
      || (a.startDate || '9999').localeCompare(b.startDate || '9999')
      || (a.title || '').localeCompare(b.title || ''));

  const summary = PLAN_STATUSES.reduce((acc, s) => ({ ...acc, [s.key]: shown.filter(p => p.status === s.key).length }), {});
  const done = shown.length ? Math.round((summary.completed / shown.length) * 100) : 0;
  const anyFilter = dept || year || leadership || status || term;
  const clear = () => { setDept(''); setYear(''); setLeadership(''); setStatus(''); setSearch(''); };

  const remove = async (p) => {
    const ok = await confirm({
      title: `Delete "${p.title}"?`,
      message: `${departmentLabel(p.department)} · ${p.year}. This work plan will be removed permanently.`,
    });
    if (!ok) return;
    setDeletingId(p.id);
    try {
      await deleteDoc(doc(db, 'workPlans', p.id));
      toast.success('Work plan deleted.');
    } catch {
      toast.error('Failed to delete the work plan.');
    } finally {
      setDeletingId(null);
    }
  };

  const groups = dept ? [DEPARTMENTS.find(d => d.key === dept)] : DEPARTMENTS;

  return (
    <>
      <div className="stats-grid six wp-stats">
        {[
          { icon: <FiClipboard />, tone: 'info', num: shown.length, label: 'Activities' },
          { icon: <FiFlag />, tone: 'info', num: summary.planned, label: 'Planned' },
          { icon: <FiClock />, tone: 'warning', num: summary.ongoing, label: 'Ongoing' },
          { icon: <FiCheckCircle />, tone: 'success', num: summary.completed, label: 'Completed' },
          { icon: <FiPauseCircle />, tone: 'danger', num: summary.deferred, label: 'Deferred' },
          { icon: <FiTarget />, tone: 'success', num: `${done}%`, label: 'Completion' },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <div className={`stat-icon ${s.tone}`}>{s.icon}</div>
            <div className="stat-info"><div className="stat-num">{s.num}</div><div className="stat-label">{s.label}</div></div>
          </div>
        ))}
      </div>

      <div className="chip-group wp-tabs" role="group" aria-label="Department">
        <button type="button" className="chip" aria-pressed={!dept} onClick={() => setDept('')}>
          All departments <span className="chip-count">{base.length}</span>
        </button>
        {DEPARTMENTS.map(d => (
          <button key={d.key} type="button" className="chip" aria-pressed={dept === d.key} onClick={() => setDept(d.key)}>
            {d.short} <span className="chip-count">{base.filter(p => p.department === d.key).length}</span>
          </button>
        ))}
      </div>

      <div className="admin-toolbar">
        <div className="form-input-wrap admin-toolbar-search">
          <FiSearch className="form-input-icon" />
          <input className="form-input with-icon" placeholder="Search work plans…" aria-label="Search work plans"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="form-select admin-toolbar-filter" aria-label="Filter by year" value={year} onChange={e => setYear(e.target.value)}>
          <option value="">All years</option>
          {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
        </select>
        <select className="form-select admin-toolbar-filter" aria-label="Filter by leadership" value={leadership} onChange={e => setLeadership(e.target.value)}>
          <option value="">All leadership</option>
          {leaderships.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <select className="form-select admin-toolbar-filter" aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {PLAN_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
          <FiPlus /> New work plan
        </button>
      </div>

      {anyFilter && (
        <div className="wp-filter-status">
          <span role="status"><span className="num">{shown.length}</span> of <span className="num">{plans.length}</span> work plans</span>
          <button type="button" className="btn btn-tertiary btn-sm" onClick={clear}><FiX /> Clear filters</button>
        </div>
      )}

      {loading ? <Loader text="Loading work plans…" />
        : failed ? (
          <div className="notice notice-error" role="alert"><FiAlertCircle /> Work plans could not be loaded. Check your connection, or publish the latest firestore.rules.</div>
        ) : shown.length === 0 ? (
          <div className="panel"><div className="inline-empty">
            <FiClipboard />
            <p>{plans.length ? 'No work plans match these filters.' : 'No work plans yet. Add the first activity for a department.'}</p>
          </div></div>
        ) : (
          groups.map(d => {
            const list = shown.filter(p => p.department === d.key);
            if (!list.length) return null;
            const completed = list.filter(p => p.status === 'completed').length;
            return (
              <section key={d.key} className="panel wp-group" aria-labelledby={`wp-${d.key}`}>
                <div className="panel-header">
                  <div>
                    <h2 id={`wp-${d.key}`} className="panel-title">{d.label}</h2>
                    <p className="panel-subtitle"><span className="num">{completed}</span> of <span className="num">{list.length}</span> completed</p>
                  </div>
                  <span className="panel-count">{list.length}</span>
                </div>
                <div className="panel-body">
                  <ul className="wp-list">
                    {list.map(p => (
                      <PlanCard key={p.id} plan={p} onEdit={setEditing} onDelete={remove} deleting={deletingId === p.id} />
                    ))}
                  </ul>
                </div>
              </section>
            );
          })
        )}

      <AnimatePresence>
        {editing !== undefined && (
          <PlanFormModal
            key={editing?.id || 'new'}
            plan={editing}
            defaults={{ department: dept, year: year || THIS_YEAR, leadership }}
            leaderships={leaderships}
            user={user}
            onClose={() => setEditing(undefined)}
          />
        )}
      </AnimatePresence>
      {confirmDialog}
    </>
  );
}
