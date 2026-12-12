import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection, addDoc, updateDoc, deleteDoc, doc,
  serverTimestamp, onSnapshot, query, orderBy,
  where, getDocs, limit
} from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { isAdminUser } from '../config/access';
import { toast } from 'react-hot-toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  FiHome, FiUsers, FiCalendar, FiClock, FiCheck, FiX,
  FiEdit3, FiTrash2, FiPlus, FiSearch,
  FiDownload, FiShare2, FiChevronLeft, FiChevronRight,
  FiArrowLeft, FiFileText, FiBarChart2,
  FiCopy, FiCheckCircle, FiUser, FiPhone, FiMail, FiLock
} from 'react-icons/fi';
import AdminShell from '../components/AdminShell';
import FormModal, { Field } from '../components/FormModal';
import { invalidProps } from '../utils/forms';
import { Loader } from '../components/Loader';
import { useConfirm } from '../hooks/useConfirm';
import { voiceKey } from '../utils/voice';
import '../styles/Attendance.css';

/* ── Constants ─────────────────────────────────────────────────────── */
const SESSION_TYPES = ['Choir Practice', 'Sabbath Service', 'Special Program', 'Meeting', 'Evangelism', 'Other'];
const VOICE_PARTS   = ['Soprano', 'Alto', 'Tenor', 'Bass'];
const GENDERS       = ['Male', 'Female'];
const STATUSES      = ['present', 'absent', 'late', 'excused'];

/* ── Helpers ────────────────────────────────────────────────────────── */
function statusLabel(s) {
  return { present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' }[s] || '—';
}
const STATUS_ICONS = { present: FiCheck, absent: FiX, late: FiClock, excused: FiFileText };
function today() {
  return new Date().toISOString().slice(0, 10);
}
function formatDate(d) {
  if (!d) return '';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
function initials(name = '') {
  return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

/* ── AttDashboard ───────────────────────────────────────────────────── */
function AttDashboard({ members, sessions, onOpenSession, onNavigate }) {
  const [todayStats, setTodayStats] = useState({ present: 0, absent: 0, late: 0, excused: 0 });
  const todayStr = today();
  const todaySessions = sessions.filter(s => s.date === todayStr);
  const latestSession = sessions[0] || null;

  useEffect(() => {
    if (!latestSession) return;
    const q = query(collection(db, 'attendanceRecords'), where('sessionId', '==', latestSession.id));
    getDocs(q).then(snap => {
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      snap.docs.forEach(d => { const s = d.data().status; if (counts[s] !== undefined) counts[s]++; });
      setTodayStats(counts);
    });
  }, [latestSession?.id]);

  const totalRecorded = Object.values(todayStats).reduce((a, b) => a + b, 0);
  const attendanceRate = totalRecorded > 0
    ? Math.round((todayStats.present + todayStats.late) / totalRecorded * 100)
    : 0;

  const stats = [
    { icon: <FiUsers />,       tone: 'info',    num: members.length,     label: 'Total Members' },
    { icon: <FiCalendar />,    tone: 'info',    num: sessions.length,    label: 'Total Sessions' },
    { icon: <FiCheckCircle />, tone: 'success', num: todayStats.present, label: 'Present (Latest)' },
    { icon: <FiX />,           tone: 'danger',  num: todayStats.absent,  label: 'Absent (Latest)' },
    { icon: <FiClock />,       tone: 'warning', num: todayStats.late,    label: 'Late (Latest)' },
    { icon: <FiBarChart2 />,   tone: 'neutral', num: `${attendanceRate}%`, label: 'Attendance Rate' },
  ];

  return (
    <>
      <div className="stats-grid six">
        {stats.map(s => (
          <div key={s.label} className="stat-card">
            <div className={`stat-icon ${s.tone}`}>{s.icon}</div>
            <div className="stat-info">
              <div className="stat-num">{s.num}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Recent Sessions</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('sessions')}>
            View all <FiChevronRight />
          </button>
        </div>
        <div className="panel-body">
          {sessions.length === 0 ? (
            <div className="inline-empty"><FiCalendar /><p>No sessions yet. Create one to get started.</p></div>
          ) : (
            <div className="att-recent-list">
              {sessions.slice(0, 5).map(s => (
                <button
                  key={s.id}
                  type="button"
                  className="att-recent-item"
                  onClick={() => onOpenSession(s)}
                >
                  <div className="att-recent-icon"><FiCalendar /></div>
                  <div className="att-recent-info">
                    <div className="att-recent-title">{s.title}</div>
                    <div className="att-recent-meta">{s.type} · <span className="num">{formatDate(s.date)}</span></div>
                  </div>
                  <FiChevronRight />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ── Member form (modal) ────────────────────────────────────────────── */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMPTY_MEMBER = { name: '', gender: '', voicePart: '', phone: '', email: '' };

function validateMember(f) {
  const e = {};
  if (!f.name.trim()) e.name = 'Enter the member’s full name.';
  else if (f.name.trim().length < 2) e.name = 'The name is too short.';
  if (!f.gender) e.gender = 'Select a gender.';
  if (!f.voicePart) e.voicePart = 'Select a voice part.';
  if (f.phone.trim() && !/^[+\d][\d\s-]{6,}$/.test(f.phone.trim())) e.phone = 'Enter a valid phone number, like +255 712 345 678.';
  if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) e.email = 'Enter a valid email address.';
  return e;
}

// member: null to add, or the member being edited
function MemberFormModal({ member, onClose }) {
  const [form, setForm] = useState(() => member
    ? { name: member.name || '', gender: member.gender || '', voicePart: member.voicePart || '', phone: member.phone || '', email: member.email || '' }
    : EMPTY_MEMBER);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = k => e => { setForm(p => ({ ...p, [k]: e.target.value })); setErrors(p => ({ ...p, [k]: undefined })); };

  const save = async () => {
    const found = validateMember(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    const data = {
      name: form.name.trim().replace(/\s+/g, ' '),
      gender: form.gender,
      voicePart: form.voicePart,
      phone: form.phone.trim(),
      email: form.email.trim().toLowerCase(),
    };
    try {
      if (member) {
        // Updates this member only; attendance history keeps its own record ids
        await updateDoc(doc(db, 'members', member.id), { ...data, updatedAt: serverTimestamp() });
        toast.success('Member updated.');
      } else {
        const ref = await addDoc(collection(db, 'members'), { ...data, createdAt: serverTimestamp() });
        await updateDoc(ref, { membershipId: 'TIA-' + ref.id.slice(0, 6).toUpperCase() });
        toast.success('Member added.');
      }
      onClose();
    } catch (err) {
      console.error('[members] save failed:', err?.code || 'error');
      toast.error(err?.code === 'permission-denied' ? 'You do not have permission to save members.' : 'Failed to save member. Please try again.');
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={member ? `Edit ${member.name}` : 'Add new member'}
      subtitle={member ? (member.membershipId ? `Member ID ${member.membershipId}` : 'Update member details') : 'Add a singer to the choir list'}
      onClose={onClose}
      onSubmit={save}
      busy={saving}
      submitLabel={member ? 'Save changes' : 'Add member'}
      submitIcon={member ? <FiCheck /> : <FiPlus />}
    >
      <Field id="member-name" label="Full name" required error={errors.name}>
        <div className="form-input-wrap">
          <FiUser className="form-input-icon" />
          <input id="member-name" className={`form-input with-icon${errors.name ? ' is-invalid' : ''}`} placeholder="e.g. John Doe"
            autoComplete="off" value={form.name} onChange={set('name')} {...invalidProps('member-name', errors.name)} />
        </div>
      </Field>
      <div className="form-row">
        <Field id="member-gender" label="Gender" required error={errors.gender}>
          <select id="member-gender" className={`form-select${errors.gender ? ' is-invalid' : ''}`} value={form.gender} onChange={set('gender')} {...invalidProps('member-gender', errors.gender)}>
            <option value="">Select gender</option>
            {GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
        <Field id="member-voice" label="Voice part" required error={errors.voicePart}>
          <select id="member-voice" className={`form-select${errors.voicePart ? ' is-invalid' : ''}`} value={form.voicePart} onChange={set('voicePart')} {...invalidProps('member-voice', errors.voicePart)}>
            <option value="">Select voice part</option>
            {VOICE_PARTS.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </Field>
      </div>
      <div className="form-row">
        <Field id="member-phone" label="Phone (optional)" error={errors.phone}>
          <div className="form-input-wrap">
            <FiPhone className="form-input-icon" />
            <input id="member-phone" type="tel" className={`form-input with-icon${errors.phone ? ' is-invalid' : ''}`} placeholder="+255..."
              value={form.phone} onChange={set('phone')} {...invalidProps('member-phone', errors.phone)} />
          </div>
        </Field>
        <Field id="member-email" label="Email (optional)" error={errors.email}>
          <div className="form-input-wrap">
            <FiMail className="form-input-icon" />
            <input id="member-email" type="email" className={`form-input with-icon${errors.email ? ' is-invalid' : ''}`} placeholder="member@email.com"
              autoCapitalize="none" spellCheck={false} value={form.email} onChange={set('email')} {...invalidProps('member-email', errors.email)} />
          </div>
        </Field>
      </div>
      <p className="form-hint"><FiLock aria-hidden="true" /> Phone and email are private: they are never shown on the public website.</p>
    </FormModal>
  );
}

/* ── MembersView ────────────────────────────────────────────────────── */
function MembersView({ members }) {
  const [confirm, confirmDialog] = useConfirm();
  const [search, setSearch]       = useState('');
  // undefined: closed, null: adding, member: editing
  const [editing, setEditing]     = useState(undefined);
  const [deleting, setDeleting]   = useState(null);

  const openAdd = () => setEditing(null);
  const openEdit = m => setEditing(m);
  const closeForm = () => setEditing(undefined);

  const handleDelete = async m => {
    const ok = await confirm({
      title: `Delete "${m.name}"?`,
      message: 'This removes the member from the choir list. This cannot be undone.',
    });
    if (!ok) return;
    setDeleting(m.id);
    try {
      await deleteDoc(doc(db, 'members', m.id));
      toast.success('Member deleted.');
    } catch {
      toast.error('Failed to delete member.');
    } finally {
      setDeleting(null);
    }
  };

  const filtered = members.filter(m =>
    m.name.toLowerCase().includes(search.toLowerCase()) ||
    (m.membershipId || '').toLowerCase().includes(search.toLowerCase())
  );

  const voiceGroups = ['Soprano', 'Alto', 'Tenor', 'Bass'];

  return (
    <>
      <div className="att-toolbar">
        <div className="form-input-wrap att-toolbar-search">
          <FiSearch className="form-input-icon" />
          <input
            className="form-input with-icon"
            placeholder="Search members..."
            aria-label="Search members"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          <FiPlus /> Add Member
        </button>
      </div>

      <AnimatePresence>
        {editing !== undefined && (
          <MemberFormModal key={editing?.id || 'new'} member={editing} onClose={closeForm} />
        )}
      </AnimatePresence>

      {filtered.length === 0 ? (
        <div className="inline-empty"><FiUsers /><p>{search ? 'No members match your search.' : 'No members yet. Add the first one!'}</p></div>
      ) : (
        voiceGroups.map(vp => {
          const group = filtered.filter(m => m.voicePart === vp);
          if (!group.length) return null;
          return (
            <div key={vp} className="panel">
              <div className="panel-header">
                <h2 className="panel-title">{vp}</h2>
                <span className="panel-count">{group.length}</span>
              </div>
              <div className="panel-body">
                <div className="att-list">
                  {group.map(m => (
                    <div key={m.id} className="att-member-item">
                      <div className={`avatar voice-fill ${voiceKey(m.voicePart)}`} aria-hidden="true">
                        {initials(m.name)}
                      </div>
                      <div className="att-member-info">
                        <div className="att-member-name">{m.name}</div>
                        <div className="att-member-meta">
                          <span>{m.gender}</span>
                          {m.membershipId && <span className="att-member-id num">{m.membershipId}</span>}
                          {m.phone && <span className="num">{m.phone}</span>}
                        </div>
                      </div>
                      <div className="att-member-actions">
                        <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => openEdit(m)} title="Edit" aria-label={`Edit ${m.name}`}><FiEdit3 /></button>
                        <button type="button" className="btn btn-danger btn-icon btn-sm" onClick={() => handleDelete(m)} disabled={deleting === m.id} title="Delete" aria-label={`Delete ${m.name}`}>
                          {deleting === m.id ? <span className="spinner" /> : <FiTrash2 />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })
      )}
      {confirmDialog}
    </>
  );
}

/* ── Session form (modal) ───────────────────────────────────────────── */
function validateSession(f) {
  const e = {};
  if (!f.title.trim()) e.title = 'Enter a session title.';
  if (!f.type) e.type = 'Select a session type.';
  if (!f.date) e.date = 'Choose the session date.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = 'Enter a valid date.';
  return e;
}

// session: null to create, or the session being edited
function SessionFormModal({ session, onClose }) {
  const [form, setForm] = useState(() => session
    ? { title: session.title || '', type: session.type || '', date: session.date || today(), time: session.time || '', description: session.description || '' }
    : { title: '', type: '', date: today(), time: '', description: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = k => e => { setForm(p => ({ ...p, [k]: e.target.value })); setErrors(p => ({ ...p, [k]: undefined })); };
  // Older sessions may carry a type that is no longer in the list
  const types = session?.type && !SESSION_TYPES.includes(session.type) ? [session.type, ...SESSION_TYPES] : SESSION_TYPES;

  const save = async () => {
    const found = validateSession(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    const data = {
      title: form.title.trim(),
      type: form.type,
      date: form.date,
      time: form.time,
      description: form.description.trim(),
    };
    try {
      if (session) {
        // The same document is updated: its attendance records stay attached
        await updateDoc(doc(db, 'attendanceSessions', session.id), { ...data, updatedAt: serverTimestamp() });
        toast.success('Session updated.');
      } else {
        await addDoc(collection(db, 'attendanceSessions'), { ...data, createdAt: serverTimestamp() });
        toast.success('Session created.');
      }
      onClose();
    } catch (err) {
      console.error('[sessions] save failed:', err?.code || 'error');
      toast.error('Failed to save the session. Please try again.');
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={session ? 'Edit session' : 'Create attendance session'}
      subtitle={session ? session.title : 'Choir practice, service or meeting'}
      onClose={onClose}
      onSubmit={save}
      busy={saving}
      submitLabel={session ? 'Save changes' : 'Create session'}
      submitIcon={session ? <FiCheck /> : <FiPlus />}
    >
      <div className="form-row">
        <Field id="session-title" label="Session title" required error={errors.title}>
          <input id="session-title" className={`form-input${errors.title ? ' is-invalid' : ''}`} placeholder="e.g. Sunday Rehearsal"
            value={form.title} onChange={set('title')} {...invalidProps('session-title', errors.title)} />
        </Field>
        <Field id="session-type" label="Session type" required error={errors.type}>
          <select id="session-type" className={`form-select${errors.type ? ' is-invalid' : ''}`} value={form.type} onChange={set('type')} {...invalidProps('session-type', errors.type)}>
            <option value="">Select type</option>
            {types.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
      </div>
      <div className="form-row">
        <Field id="session-date" label="Date" required error={errors.date}>
          <input id="session-date" type="date" className={`form-input num${errors.date ? ' is-invalid' : ''}`} value={form.date} onChange={set('date')} {...invalidProps('session-date', errors.date)} />
        </Field>
        <Field id="session-time" label="Time">
          <input id="session-time" type="time" className="form-input num" value={form.time} onChange={set('time')} />
        </Field>
      </div>
      <Field id="session-description" label="Description (optional)">
        <textarea id="session-description" className="form-textarea" placeholder="Notes about this session..." value={form.description} onChange={set('description')} rows={3} />
      </Field>
    </FormModal>
  );
}

/* ── SessionsView ───────────────────────────────────────────────────── */
function SessionsView({ sessions, onOpenSession }) {
  const [confirm, confirmDialog] = useConfirm();
  // undefined: closed, null: creating, session: editing
  const [editing, setEditing]   = useState(undefined);
  const [deleting, setDeleting] = useState(null);

  const handleDelete = async s => {
    const ok = await confirm({
      title: `Delete session "${s.title}"?`,
      message: 'All attendance records for this session will also be deleted. This cannot be undone.',
    });
    if (!ok) return;
    setDeleting(s.id);
    try {
      const q = query(collection(db, 'attendanceRecords'), where('sessionId', '==', s.id));
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'attendanceSessions', s.id));
      toast.success('Session deleted.');
    } catch {
      toast.error('Failed to delete session.');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <>
      <div className="att-toolbar att-toolbar-end">
        <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
          <FiPlus /> New Session
        </button>
      </div>

      <AnimatePresence>
        {editing !== undefined && (
          <SessionFormModal key={editing?.id || 'new'} session={editing} onClose={() => setEditing(undefined)} />
        )}
      </AnimatePresence>

      {sessions.length === 0 ? (
        <div className="inline-empty"><FiCalendar /><p>No sessions yet. Create one above.</p></div>
      ) : (
        <div className="att-sessions-grid">
          {sessions.map(s => (
            <div key={s.id} className="att-session-card">
              <div className="att-session-card-header">
                <span className="badge"><FiCalendar />{s.type}</span>
                <span className="att-session-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-icon btn-sm att-session-edit"
                  onClick={() => setEditing(s)}
                  title="Edit session"
                  aria-label={`Edit session ${s.title}`}
                >
                  <FiEdit3 />
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-icon btn-sm att-session-delete"
                  onClick={() => handleDelete(s)}
                  disabled={deleting === s.id}
                  title="Delete session"
                  aria-label={`Delete session ${s.title}`}
                >
                  {deleting === s.id ? <span className="spinner" /> : <FiTrash2 />}
                </button>
                </span>
              </div>
              <button type="button" className="att-session-title" onClick={() => onOpenSession(s)}>
                {s.title}
              </button>
              <div className="att-session-date">
                <FiClock />
                <span className="num">{formatDate(s.date)}{s.time ? ` · ${s.time}` : ''}</span>
              </div>
              <div className="att-session-footer">
                <span className="att-session-stat"><FiUsers /> Record attendance</span>
                <span className="att-session-open-btn" aria-hidden="true">Open <FiChevronRight /></span>
              </div>
            </div>
          ))}
        </div>
      )}
      {confirmDialog}
    </>
  );
}

/* ── RecordAttendance ───────────────────────────────────────────────── */
function RecordAttendance({ session, members, onBack }) {
  const [records, setRecords]   = useState({}); // { memberId: { id, status } }
  const [savingId, setSavingId] = useState(null);
  const [search, setSearch]     = useState('');
  const [filterVoice, setFilterVoice] = useState('');
  const [loaded, setLoaded]     = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [editingSession, setEditingSession] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'attendanceRecords'), where('sessionId', '==', session.id));
    getDocs(q).then(snap => {
      const map = {};
      snap.docs.forEach(d => { map[d.data().memberId] = { id: d.id, status: d.data().status }; });
      setRecords(map);
      setLoaded(true);
    }).catch(err => {
      console.error('[record] load failed:', err?.code || 'error');
      setLoadError(true);
      setLoaded(true);
    });
  }, [session.id]);

  const markAttendance = useCallback(async (member, status) => {
    const prev = records[member.id];
    if (prev?.status === status) return; // no change
    setSavingId(member.id);
    setRecords(r => ({ ...r, [member.id]: { ...(r[member.id] || {}), status } }));
    try {
      if (prev?.id) {
        await updateDoc(doc(db, 'attendanceRecords', prev.id), {
          status,
          memberName: member.name,
          memberVoicePart: member.voicePart,
          sessionTitle: session.title,
          sessionType: session.type,
          sessionDate: session.date,
          timestamp: serverTimestamp(),
        });
      } else {
        const ref = await addDoc(collection(db, 'attendanceRecords'), {
          memberId: member.id,
          sessionId: session.id,
          memberName: member.name,
          memberVoicePart: member.voicePart,
          sessionTitle: session.title,
          sessionType: session.type,
          sessionDate: session.date,
          status,
          timestamp: serverTimestamp(),
        });
        setRecords(r => ({ ...r, [member.id]: { id: ref.id, status } }));
      }
    } catch {
      toast.error('Failed to save. Try again.');
      setRecords(r => ({ ...r, [member.id]: prev || {} }));
    } finally {
      setSavingId(null);
    }
  }, [records, session]);

  const markAll = async (status) => {
    for (const m of members) {
      await markAttendance(m, status);
    }
    toast.success(`All members marked as ${status}.`);
  };

  const filtered = members.filter(m => {
    const nameMatch = m.name.toLowerCase().includes(search.toLowerCase());
    const voiceMatch = !filterVoice || m.voicePart === filterVoice;
    return nameMatch && voiceMatch;
  });

  const summary = STATUSES.reduce((acc, s) => {
    acc[s] = Object.values(records).filter(r => r.status === s).length;
    return acc;
  }, {});
  const unmarked = members.length - Object.keys(records).filter(id => records[id]?.status).length;

  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm att-back-link" onClick={onBack}>
        <FiArrowLeft /> Back to Sessions
      </button>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{session.title}</h2>
            <div className="panel-subtitle">
              {session.type} · <span className="num">{formatDate(session.date)}{session.time ? ` · ${session.time}` : ''}</span>
            </div>
          </div>
          <div className="att-record-head-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingSession(true)}>
              <FiEdit3 /> Edit session
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => markAll('present')} disabled={!loaded || loadError}>
              <FiCheck /> All Present
            </button>
          </div>
        </div>
        <AnimatePresence>
          {editingSession && <SessionFormModal session={session} onClose={() => setEditingSession(false)} />}
        </AnimatePresence>
        <div className="panel-body">
          <div className="att-summary-bar">
            <span className="att-summary-chip present"><span className="dot"/><span className="num">{summary.present}</span> Present</span>
            <span className="att-summary-chip absent"><span className="dot"/><span className="num">{summary.absent}</span> Absent</span>
            <span className="att-summary-chip late"><span className="dot"/><span className="num">{summary.late}</span> Late</span>
            <span className="att-summary-chip excused"><span className="dot"/><span className="num">{summary.excused}</span> Excused</span>
            {unmarked > 0 && <span className="att-summary-unmarked"><span className="num">{unmarked}</span> unmarked</span>}
          </div>

          <div className="att-record-toolbar">
            <div className="form-input-wrap att-toolbar-search">
              <FiSearch className="form-input-icon" />
              <input
                className="form-input with-icon"
                placeholder="Search member..."
                aria-label="Search member"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <select className="form-select att-filter" aria-label="Filter by voice part" value={filterVoice} onChange={e => setFilterVoice(e.target.value)}>
              <option value="">All voices</option>
              {VOICE_PARTS.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>

          {!loaded ? (
            <Loader text="Loading records..." />
          ) : loadError ? (
            <div className="notice notice-error" role="alert"><FiX /> Could not load this session’s records. Go back and open it again.</div>
          ) : filtered.length === 0 ? (
            <div className="inline-empty"><FiUsers /><p>No members found.</p></div>
          ) : (
            <div className="att-record-list">
              {filtered.map(m => {
                const rec = records[m.id];
                const status = rec?.status || null;
                const isSaving = savingId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`att-record-row${status ? ` ${status}-row` : ''}`}
                  >
                    <div className="att-record-member">
                      <div className={`avatar voice-fill ${voiceKey(m.voicePart)}`} aria-hidden="true">
                        {initials(m.name)}
                      </div>
                      <div className="att-record-text">
                        <div className="att-record-name">{m.name}</div>
                        <div className="att-record-voice">{m.voicePart}</div>
                      </div>
                    </div>
                    <div className="att-status-btns">
                      {STATUSES.map(s => {
                        const Icon = STATUS_ICONS[s];
                        return (
                          <button
                            key={s}
                            type="button"
                            title={statusLabel(s)}
                            aria-label={`Mark ${m.name} ${statusLabel(s).toLowerCase()}`}
                            aria-pressed={status === s}
                            className={`att-status-btn ${s}${status === s ? ' active' : ''}${isSaving ? ' saving' : ''}`}
                            onClick={() => !isSaving && markAttendance(m, s)}
                            disabled={isSaving}
                          >
                            {isSaving && status === s ? <span className="spinner" /> : <Icon />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ── Record edit (modal) ────────────────────────────────────────────── */
function RecordFormModal({ record, memberName, sessionLabel, onClose }) {
  const [status, setStatus] = useState(record.status || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!STATUSES.includes(status)) { setError('Choose a status.'); return; }
    if (status === record.status) { onClose(); return; }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'attendanceRecords', record.id), { status, timestamp: serverTimestamp() });
      toast.success('Attendance updated.');
      onClose();
    } catch (err) {
      console.error('[history] update failed:', err?.code || 'error');
      toast.error('Failed to update the record. Please try again.');
      setSaving(false);
    }
  };

  return (
    <FormModal title="Edit attendance" subtitle={`${memberName} · ${sessionLabel}`} onClose={onClose} onSubmit={save} busy={saving}>
      <fieldset className="record-status-field">
        <legend className="form-label">Status</legend>
        <div className="record-status-options">
          {STATUSES.map(s => {
            const Icon = STATUS_ICONS[s];
            return (
              <label key={s} className={`record-status-option ${s}${status === s ? ' selected' : ''}`}>
                <input type="radio" name="record-status" value={s} checked={status === s} onChange={() => { setStatus(s); setError(''); }} />
                <Icon aria-hidden="true" /> {statusLabel(s)}
              </label>
            );
          })}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </fieldset>
    </FormModal>
  );
}

/* ── HistoryView ────────────────────────────────────────────────────── */
function HistoryView({ members, sessions }) {
  const [confirm, confirmDialog] = useConfirm();
  const [editingRecord, setEditingRecord] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [records, setRecords]     = useState([]);
  const [loading, setLoading]     = useState(true);
  const [filterMember, setFilterMember] = useState('');
  const [filterVoice, setFilterVoice]   = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDate, setFilterDate]     = useState('');
  const [page, setPage]           = useState(1);
  const PER_PAGE = 20;

  useEffect(() => {
    setLoading(true);
    const q = query(
      collection(db, 'attendanceRecords'),
      orderBy('timestamp', 'desc'),
      limit(500)
    );
    const unsub = onSnapshot(q, snap => {
      setRecords(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, err => {
      console.error('[history] load failed:', err?.code || 'error');
      setLoading(false);
    });
    return unsub;
  }, []);

  // Current names from the member and session documents, so an edited
  // member or session shows its new name here without rewriting old records
  const memberById = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const sessionById = useMemo(() => new Map(sessions.map(s => [s.id, s])), [sessions]);
  const view = r => {
    const m = memberById.get(r.memberId);
    const s = sessionById.get(r.sessionId);
    return {
      memberName: m?.name || r.memberName || '—',
      voicePart: m?.voicePart || r.memberVoicePart || '',
      sessionTitle: s?.title || r.sessionTitle || '—',
      sessionDate: s?.date || r.sessionDate || '',
    };
  };

  const deleteRecord = async (r) => {
    const v = view(r);
    const ok = await confirm({
      title: 'Delete this attendance record?',
      message: `${v.memberName} · ${v.sessionTitle}. The member will show as unmarked for this session. This cannot be undone.`,
    });
    if (!ok) return;
    setDeletingId(r.id);
    try {
      await deleteDoc(doc(db, 'attendanceRecords', r.id));
      toast.success('Record deleted.');
    } catch (err) {
      console.error('[history] delete failed:', err?.code || 'error');
      toast.error('Failed to delete the record.');
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = records.filter(r => {
    const v = view(r);
    if (filterMember && r.memberId !== filterMember) return false;
    if (filterVoice  && v.voicePart !== filterVoice) return false;
    if (filterStatus && r.status !== filterStatus) return false;
    if (filterDate   && v.sessionDate !== filterDate) return false;
    return true;
  });

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paged = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const resetFilters = () => { setFilterMember(''); setFilterVoice(''); setFilterStatus(''); setFilterDate(''); setPage(1); };

  return (
    <>
      <div className="att-filters">
        <select className="form-select att-filter" aria-label="Filter by member" value={filterMember} onChange={e => { setFilterMember(e.target.value); setPage(1); }}>
          <option value="">All Members</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select className="form-select att-filter" aria-label="Filter by voice part" value={filterVoice} onChange={e => { setFilterVoice(e.target.value); setPage(1); }}>
          <option value="">All Voices</option>
          {VOICE_PARTS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <select className="form-select att-filter" aria-label="Filter by status" value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <input
          type="date"
          className="form-input att-filter num"
          aria-label="Filter by date"
          value={filterDate}
          onChange={e => { setFilterDate(e.target.value); setPage(1); }}
        />
        {(filterMember || filterVoice || filterStatus || filterDate) && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
            <FiX /> Clear
          </button>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Attendance Records</h2>
          <span className="panel-count">{filtered.length}</span>
        </div>
        <div>
          {loading ? (
            <Loader text="Loading records..." />
          ) : paged.length === 0 ? (
            <div className="inline-empty"><FiFileText /><p>No records match your filters.</p></div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Voice Part</th>
                      <th>Session</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th><span className="visually-hidden">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map(r => {
                      const v = view(r);
                      return (
                        <tr key={r.id}>
                          <td data-label="Member" className="cell-strong">{v.memberName}</td>
                          <td data-label="Voice Part"><span className={`voice-badge ${voiceKey(v.voicePart)}`}>{v.voicePart || '—'}</span></td>
                          <td data-label="Session">{v.sessionTitle}</td>
                          <td data-label="Date" className="cell-date">{v.sessionDate ? formatDate(v.sessionDate) : '—'}</td>
                          <td data-label="Status"><span className={`status-badge ${r.status}`}>{statusLabel(r.status)}</span></td>
                          <td data-label="Actions" className="cell-actions">
                            <div className="table-actions">
                              <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => setEditingRecord(r)}
                                title="Edit" aria-label={`Edit ${v.memberName}, ${v.sessionTitle}`}><FiEdit3 /></button>
                              <button type="button" className="btn btn-danger btn-icon btn-sm" onClick={() => deleteRecord(r)} disabled={deletingId === r.id}
                                title="Delete" aria-label={`Delete ${v.memberName}, ${v.sessionTitle}`}>
                                {deletingId === r.id ? <span className="spinner" /> : <FiTrash2 />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="pagination">
                  <button type="button" className="page-btn" onClick={() => setPage(p => p - 1)} disabled={page === 1} aria-label="Previous page"><FiChevronLeft /></button>
                  {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                    const p = totalPages <= 7 ? i + 1 : page <= 4 ? i + 1 : page + i - 3;
                    if (p < 1 || p > totalPages) return null;
                    return <button key={p} type="button" className={`page-btn${page === p ? ' active' : ''}`} onClick={() => setPage(p)} aria-label={`Page ${p}`} aria-current={page === p ? 'page' : undefined}>{p}</button>;
                  })}
                  <button type="button" className="page-btn" onClick={() => setPage(p => p + 1)} disabled={page === totalPages} aria-label="Next page"><FiChevronRight /></button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <AnimatePresence>
        {editingRecord && (() => {
          const v = view(editingRecord);
          return (
            <RecordFormModal
              key={editingRecord.id}
              record={editingRecord}
              memberName={v.memberName}
              sessionLabel={`${v.sessionTitle}${v.sessionDate ? ` · ${formatDate(v.sessionDate)}` : ''}`}
              onClose={() => setEditingRecord(null)}
            />
          );
        })()}
      </AnimatePresence>
      {confirmDialog}
    </>
  );
}

/* ── ReportsView ────────────────────────────────────────────────────── */
function ReportsView({ sessions, members }) {
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [generating, setGenerating] = useState('');

  const session = sessions.find(s => s.id === selectedSessionId) || null;

  const getSessionRecords = async () => {
    if (!session) return [];
    const q = query(collection(db, 'attendanceRecords'), where('sessionId', '==', session.id));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data());
  };

  const buildRows = (records) => {
    const recMap = {};
    records.forEach(r => { recMap[r.memberId] = r.status; });
    return members.map(m => ({
      name: m.name,
      voicePart: m.voicePart,
      gender: m.gender,
      status: statusLabel(recMap[m.id] || 'absent'),
      statusRaw: recMap[m.id] || 'absent',
    }));
  };

  const exportPDF = async () => {
    if (!session) { toast.error('Please select a session.'); return; }
    setGenerating('pdf');
    try {
      const records = await getSessionRecords();
      const rows = buildRows(records);
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      doc.setFillColor(26, 74, 46);
      doc.rect(0, 0, 210, 32, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(16);
      doc.setFont(undefined, 'bold');
      doc.text('TUCASA TIA CHOIR', 105, 13, { align: 'center' });
      doc.setFontSize(10);
      doc.setFont(undefined, 'normal');
      doc.text('Attendance Report', 105, 22, { align: 'center' });

      doc.setTextColor(30, 61, 42);
      doc.setFontSize(13);
      doc.setFont(undefined, 'bold');
      doc.text(session.title, 14, 42);
      doc.setFontSize(9);
      doc.setFont(undefined, 'normal');
      doc.setTextColor(90, 138, 106);
      doc.text(`${session.type}  ·  ${formatDate(session.date)}${session.time ? '  ·  ' + session.time : ''}`, 14, 49);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 55);

      const present  = rows.filter(r => r.statusRaw === 'present').length;
      const absent   = rows.filter(r => r.statusRaw === 'absent').length;
      const late     = rows.filter(r => r.statusRaw === 'late').length;
      const excused  = rows.filter(r => r.statusRaw === 'excused').length;
      const rate     = rows.length > 0 ? Math.round((present + late) / rows.length * 100) : 0;

      doc.setFillColor(240, 248, 244);
      doc.roundedRect(14, 60, 182, 20, 2, 2, 'F');
      doc.setTextColor(30, 61, 42);
      doc.setFontSize(8);
      doc.setFont(undefined, 'bold');
      const summaryX = [20, 56, 92, 128, 164];
      const summaryLabels = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'RATE'];
      const summaryVals   = [present, absent, late, excused, `${rate}%`];
      summaryLabels.forEach((l, i) => {
        doc.text(l, summaryX[i], 67);
        doc.setFontSize(11);
        doc.text(String(summaryVals[i]), summaryX[i], 74);
        doc.setFontSize(8);
      });

      autoTable(doc, {
        startY: 86,
        head: [['#', 'Member Name', 'Voice Part', 'Gender', 'Status']],
        body: rows.map((r, i) => [i + 1, r.name, r.voicePart, r.gender, r.status]),
        styles: { fontSize: 9, cellPadding: 3 },
        headStyles: { fillColor: [26, 74, 46], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 252, 248] },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          4: { fontStyle: 'bold' },
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 4) {
            const s = rows[data.row.index]?.statusRaw;
            const colors = { present: [76,175,125], absent: [248,113,113], late: [245,158,11], excused: [96,165,250] };
            if (colors[s]) doc.setTextColor(...colors[s]);
          }
        },
      });

      const pageCount = doc.internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(7);
        doc.setTextColor(160, 160, 160);
        doc.text(`TUCASA TIA Choir  ·  Page ${i} of ${pageCount}`, 105, 292, { align: 'center' });
      }

      doc.save(`attendance_${session.title.replace(/\s+/g, '_')}_${session.date}.pdf`);
      toast.success('PDF downloaded!');
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate PDF.');
    } finally {
      setGenerating('');
    }
  };

  const exportExcel = async () => {
    if (!session) { toast.error('Please select a session.'); return; }
    setGenerating('excel');
    try {
      const records = await getSessionRecords();
      const rows = buildRows(records);

      const data = rows.map((r, i) => ({
        '#': i + 1,
        'Member Name': r.name,
        'Voice Part': r.voicePart,
        'Gender': r.gender,
        'Status': r.status,
        'Session': session.title,
        'Session Type': session.type,
        'Date': session.date,
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      ws['!cols'] = [{ wch: 5 }, { wch: 24 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 24 }, { wch: 16 }, { wch: 12 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
      XLSX.writeFile(wb, `attendance_${session.title.replace(/\s+/g, '_')}_${session.date}.xlsx`);
      toast.success('Excel downloaded!');
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate Excel.');
    } finally {
      setGenerating('');
    }
  };

  const copyLink = () => {
    const url = `${window.location.origin}/attendance`;
    navigator.clipboard.writeText(url).then(() => toast.success('Link copied!')).catch(() => toast.error('Copy failed.'));
  };

  return (
    <>
      <div className="att-session-select-wrap">
        <label htmlFor="report-session">Select Session to Export</label>
        <select id="report-session" className="form-select" value={selectedSessionId} onChange={e => setSelectedSessionId(e.target.value)}>
          <option value="">— Choose a session —</option>
          {sessions.map(s => (
            <option key={s.id} value={s.id}>{s.title} · {formatDate(s.date)}</option>
          ))}
        </select>
      </div>

      <div className="att-reports-grid">
        <div className="att-report-card">
          <div className="att-report-card-icon pdf"><FiFileText /></div>
          <div className="att-report-card-title">PDF Report</div>
          <div className="att-report-card-desc">Generate a professional PDF with member list, attendance status and summary statistics.</div>
          <button type="button" className="btn btn-primary" onClick={exportPDF} disabled={!!generating || !selectedSessionId}>
            {generating === 'pdf' ? <><span className="spinner" /> Generating...</> : <><FiDownload /> Download PDF</>}
          </button>
        </div>

        <div className="att-report-card">
          <div className="att-report-card-icon excel"><FiFileText /></div>
          <div className="att-report-card-title">Excel Report</div>
          <div className="att-report-card-desc">Export attendance data as an XLSX spreadsheet for further analysis or record keeping.</div>
          <button type="button" className="btn btn-primary" onClick={exportExcel} disabled={!!generating || !selectedSessionId}>
            {generating === 'excel' ? <><span className="spinner" /> Generating...</> : <><FiDownload /> Download Excel</>}
          </button>
        </div>

        <div className="att-report-card">
          <div className="att-report-card-icon share"><FiShare2 /></div>
          <div className="att-report-card-title">Member Portal</div>
          <div className="att-report-card-desc">Share the public attendance portal link where members can view their own attendance history.</div>
          <button type="button" className="btn btn-secondary" onClick={copyLink}>
            <FiCopy /> Copy Portal Link
          </button>
        </div>
      </div>
    </>
  );
}

/* ── Navigation ─────────────────────────────────────────────────────── */
const ATT_NAV = [
  { key: 'dashboard', icon: <FiHome />,      label: 'Dashboard' },
  { key: 'members',   icon: <FiUsers />,     label: 'Members' },
  { key: 'sessions',  icon: <FiCalendar />,  label: 'Sessions' },
  { key: 'history',   icon: <FiFileText />,  label: 'History' },
  { key: 'reports',   icon: <FiBarChart2 />, label: 'Reports' },
];

/* ── Main ───────────────────────────────────────────────────────────── */
const TITLE_MAP = {
  dashboard: 'Dashboard',
  members:   'Members',
  sessions:  'Sessions',
  history:   'Attendance History',
  reports:   'Reports & Export',
  'record':  'Record Attendance',
};

export default function AttendanceAdmin() {
  const [user, setUser]               = useState(undefined);
  const [activeView, setActiveView]   = useState('dashboard');
  const [members, setMembers]         = useState([]);
  const [sessions, setSessions]       = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const navigate = useNavigate();

  useEffect(() => onAuthStateChanged(auth, u => setUser(u || null)), []);

  useEffect(() => {
    if (!isAdminUser(user)) return;
    const q1 = query(collection(db, 'members'), orderBy('createdAt', 'asc'));
    const q2 = query(collection(db, 'attendanceSessions'), orderBy('createdAt', 'desc'));
    const unsub1 = onSnapshot(q1, snap => setMembers(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    const unsub2 = onSnapshot(q2, snap => setSessions(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    return () => { unsub1(); unsub2(); };
  }, [user]);

  useEffect(() => {
    // Non-admin accounts are sent to /admin, which explains and offers sign-out
    if (user === null || (user && !isAdminUser(user))) navigate('/admin');
  }, [user, navigate]);

  if (user === undefined) return <div className="shell-loading"><Loader /></div>;
  if (!user || !isAdminUser(user)) return null;

  const openSession = (session) => {
    setSelectedSession(session);
    setActiveView('record');
  };

  const handleLogout = () => { signOut(auth); toast.success('Signed out.'); navigate('/admin'); };

  // The open session as it is now in Firestore, so an edit shows at once
  const liveSession = selectedSession
    ? sessions.find(s => s.id === selectedSession.id) || selectedSession
    : null;

  const currentTitle = activeView === 'record' && liveSession
    ? liveSession.title
    : (TITLE_MAP[activeView] || 'Attendance');

  return (
    <AdminShell
      title="Attendance"
      subtitle="TUCASA TIA Choir"
      pageTitle={currentTitle}
      userEmail={user.email}
      nav={ATT_NAV}
      activeView={activeView}
      onNavigate={v => { setActiveView(v); setSelectedSession(null); }}
      onLogout={handleLogout}
      linksLabel="Modules"
      links={[{ icon: <FiArrowLeft />, label: 'Back to Admin', onClick: () => navigate('/admin') }]}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activeView === 'record' ? `record-${selectedSession?.id}` : activeView}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          {activeView === 'dashboard' && (
            <AttDashboard
              members={members}
              sessions={sessions}
              onOpenSession={openSession}
              onNavigate={v => setActiveView(v)}
            />
          )}
          {activeView === 'members' && <MembersView members={members} />}
          {activeView === 'sessions' && <SessionsView sessions={sessions} onOpenSession={openSession} />}
          {activeView === 'record' && liveSession && (
            <RecordAttendance
              session={liveSession}
              members={members}
              onBack={() => setActiveView('sessions')}
            />
          )}
          {activeView === 'history' && <HistoryView members={members} sessions={sessions} />}
          {activeView === 'reports' && <ReportsView sessions={sessions} members={members} />}
        </motion.div>
      </AnimatePresence>
    </AdminShell>
  );
}
