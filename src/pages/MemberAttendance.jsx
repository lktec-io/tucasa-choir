import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  onAuthStateChanged, sendSignInLinkToEmail, isSignInWithEmailLink,
  signInWithEmailLink, signOut,
} from 'firebase/auth';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import {
  FiMail, FiSend, FiLogOut, FiAlertCircle, FiCheckCircle, FiX, FiClock,
  FiFileText, FiCalendar, FiBarChart2, FiChevronRight, FiShield, FiInbox,
} from 'react-icons/fi';
import { auth, db } from '../firebase/config';
import { voiceKey } from '../utils/voice';
import MusicStaff from '../components/music/MusicStaff';
import { GoldParticles, MusicLoader } from '../components/music/effects';
import { PageTransition, Reveal, CountUp, Stagger, StaggerItem } from '../components/motion';
import '../styles/Attendance.css';
import '../styles/MemberAttendance.css';

/*
  Verified member attendance portal.

  1. The member enters their email; Firebase emails a one-time sign-in link.
     The response is identical whether or not the email belongs to a member,
     so the form cannot be used to discover who is in the choir.
  2. Opening the link signs them in with a verified email address.
  3. Only members whose saved `email` equals that verified address, and only
     attendanceRecords for those members, can be read. firestore.rules
     enforces this on the server; the queries below merely ask for it.
*/

const EMAIL_KEY = 'tucasa.attendanceEmail';
const STATUS = {
  present: { label: 'Present', icon: FiCheckCircle },
  late:    { label: 'Late',    icon: FiClock },
  absent:  { label: 'Absent',  icon: FiX },
  excused: { label: 'Excused', icon: FiFileText },
};
const PAGE = 15;

function initials(name = '') {
  return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

function formatDate(d, opts = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!d) return '—';
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-US', opts);
}

function authMessage(err) {
  switch (err?.code) {
    case 'auth/invalid-email': return 'That email address does not look right. Please check it.';
    case 'auth/missing-email': return 'Please enter your email address.';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code': return 'This sign-in link has expired or was already used. Request a new one below.';
    case 'auth/invalid-credential': return 'This sign-in link was sent to a different email. Enter the email you used to request it.';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded': return 'Too many sign-in emails were requested. Please wait a while and try again.';
    case 'auth/network-request-failed': return 'Network problem. Check your connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-continue-uri': return 'Email sign-in is not enabled for this site yet. Please contact a choir administrator.';
    default: return 'Something went wrong. Please try again.';
  }
}

/* ── Sign-in ───────────────────────────────────────────────────────── */
function SignIn({ initialError = '' }) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState(initialError);

  const submit = async (e) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!value) return;
    setSending(true);
    setError('');
    try {
      await sendSignInLinkToEmail(auth, value, {
        url: `${window.location.origin}/attendance`,
        handleCodeInApp: true,
      });
      window.localStorage.setItem(EMAIL_KEY, value);
      setSentTo(value);
    } catch (err) {
      setError(authMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {sentTo ? (
        <motion.div
          key="sent"
          className="ma-sent"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25 }}
        >
          <div className="ma-sent-icon" aria-hidden="true"><FiInbox /></div>
          <h2 className="ma-card-title">Check your inbox</h2>
          <p className="ma-card-text" role="status">
            If <strong>{sentTo}</strong> is saved on a choir member record, a sign-in link is on its way.
            Open it on this device to see your attendance. It may take a minute; check spam too.
          </p>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => { setSentTo(''); setEmail(''); }}>
            Use a different email
          </button>
        </motion.div>
      ) : (
        <motion.form
          key="form"
          className="form-stack"
          onSubmit={submit}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25 }}
        >
          <div>
            <h2 className="ma-card-title">Sign in to view your attendance</h2>
            <p className="ma-card-text">
              Enter the email address the choir has on file for you. We will email you a secure one-time sign-in link. No password needed.
            </p>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="ma-email">Email address</label>
            <div className="form-input-wrap">
              <FiMail className="form-input-icon" aria-hidden="true" />
              <input
                id="ma-email"
                type="email"
                className="form-input with-icon"
                placeholder="you@example.com"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>
          </div>
          {error && <div className="notice notice-error" role="alert"><FiAlertCircle /> {error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={sending}>
            {sending ? <><span className="spinner" /> Sending link…</> : <><FiSend /> Email me a sign-in link</>}
          </button>
          <p className="ma-privacy"><FiShield aria-hidden="true" /> Only you can see your attendance. Your details are never shown to anyone searching the site.</p>
        </motion.form>
      )}
    </AnimatePresence>
  );
}

/* Opening the link on a different device: ask for the email again,
   which Firebase checks against the link. */
function ConfirmEmail({ onConfirm, error, busy }) {
  const [email, setEmail] = useState('');
  return (
    <form className="form-stack" onSubmit={e => { e.preventDefault(); onConfirm(email.trim().toLowerCase()); }}>
      <div>
        <h2 className="ma-card-title">Confirm your email</h2>
        <p className="ma-card-text">For your security, please re-enter the email address this sign-in link was sent to.</p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="ma-confirm">Email address</label>
        <div className="form-input-wrap">
          <FiMail className="form-input-icon" aria-hidden="true" />
          <input id="ma-confirm" type="email" className="form-input with-icon" autoComplete="email"
            value={email} onChange={e => setEmail(e.target.value)} required />
        </div>
      </div>
      {error && <div className="notice notice-error" role="alert"><FiAlertCircle /> {error}</div>}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? <><span className="spinner" /> Signing in…</> : 'Continue'}
      </button>
    </form>
  );
}

/* ── Insights ──────────────────────────────────────────────────────── */
function RateRing({ rate }) {
  return (
    <div className="ma-ring" role="img" aria-label={`Attendance rate ${rate}%`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="ma-ring-track" cx="60" cy="60" r="52" />
        <motion.circle
          className="ma-ring-fill"
          cx="60" cy="60" r="52"
          initial={{ pathLength: 0 }}
          whileInView={{ pathLength: rate / 100 }}
          viewport={{ once: true }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
        />
      </svg>
      <div className="ma-ring-label">
        <CountUp value={rate} suffix="%" className="ma-ring-num" />
        <span>attendance</span>
      </div>
    </div>
  );
}

// One bar per calendar month between the first and last recorded month
// (max 12). Months with no recorded sessions show no bar, not a zero.
function MonthlyTrend({ records }) {
  const months = useMemo(() => {
    const by = new Map();
    records.forEach(r => {
      if (!r.sessionDate) return;
      const key = r.sessionDate.slice(0, 7);
      const m = by.get(key) || { total: 0, attended: 0 };
      m.total += 1;
      if (r.status === 'present' || r.status === 'late') m.attended += 1;
      by.set(key, m);
    });
    if (!by.size) return [];
    const keys = [...by.keys()].sort();
    const [ly, lm] = keys[keys.length - 1].split('-').map(Number);
    const [fy, fm] = keys[0].split('-').map(Number);
    const span = Math.min(12, (ly - fy) * 12 + (lm - fm) + 1);
    return Array.from({ length: span }, (_, i) => {
      const d = new Date(ly, lm - 1 - (span - 1 - i), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const m = by.get(key);
      return {
        key,
        short: d.toLocaleDateString('en-US', { month: 'short' }),
        long: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        ...m,
        rate: m ? Math.round((m.attended / m.total) * 100) : null,
      };
    });
  }, [records]);

  if (months.length < 2) return null;

  return (
    <section className="panel ma-trend" aria-labelledby="ma-trend-title">
      <div className="panel-header">
        <div>
          <h2 id="ma-trend-title" className="panel-title">Monthly attendance</h2>
          <p className="panel-subtitle">Share of recorded sessions attended each month</p>
        </div>
      </div>
      <div className="panel-body">
        <div className="ma-chart">
          <div className="ma-chart-grid" aria-hidden="true">
            <span><em className="num">100%</em></span>
            <span><em className="num">50%</em></span>
            <span><em className="num">0%</em></span>
          </div>
          <ol className="ma-bars">
            {months.map((m, i) => (
              <li key={m.key} className="ma-bar-col">
                {m.rate === null ? (
                  <span className="ma-bar-empty" title={`${m.long}: no sessions recorded`}>
                    <span className="visually-hidden">{m.long}: no sessions recorded</span>
                  </span>
                ) : (
                  <span className="ma-bar-hit" tabIndex={0}>
                    <motion.span
                      className="ma-bar"
                      style={{ height: `${Math.max(m.rate, 2)}%` }}
                      initial={{ scaleY: 0 }}
                      whileInView={{ scaleY: 1 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: i * 0.05 }}
                    />
                    <span className="ma-tooltip" role="tooltip">
                      <strong>{m.long}</strong>
                      <span><span className="num">{m.attended}</span> of <span className="num">{m.total}</span> attended · <span className="num">{m.rate}%</span></span>
                    </span>
                  </span>
                )}
                <span className="ma-bar-label">{m.short}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ── Dashboard ─────────────────────────────────────────────────────── */
function Dashboard({ records }) {
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [shown, setShown] = useState(PAGE);

  // Newest session first; fall back to when it was marked
  const sorted = useMemo(() => [...records].sort((a, b) =>
    (b.sessionDate || '').localeCompare(a.sessionDate || '') ||
    (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)), [records]);

  // Same rule as the existing portal: present and late count as attended
  const stats = useMemo(() => {
    const count = s => records.filter(r => r.status === s).length;
    const present = count('present');
    const late = count('late');
    const total = records.length;
    return {
      total, present, late,
      attended: present + late,
      absent: count('absent'),
      excused: count('excused'),
      rate: total ? Math.round(((present + late) / total) * 100) : 0,
    };
  }, [records]);

  // Consecutive attended sessions, counting back from the most recent record
  const streak = useMemo(() => {
    let n = 0;
    for (const r of sorted) {
      if (r.status === 'present' || r.status === 'late') n += 1;
      else break;
    }
    return n;
  }, [sorted]);

  const filtered = sorted.filter(r =>
    (status === 'all' || r.status === status) &&
    (!from || (r.sessionDate && r.sessionDate >= from)) &&
    (!to || (r.sessionDate && r.sessionDate <= to)));
  const anyFilter = status !== 'all' || from || to;
  const latest = sorted[0];

  return (
    <div className="ma-dashboard">
      {/* Summary */}
      <Stagger className="ma-summary" gap={0.07}>
        {[
          { label: 'Sessions recorded', value: stats.total, icon: FiCalendar, tone: 'info' },
          { label: 'Attended', value: stats.attended, icon: FiCheckCircle, tone: 'success', note: stats.late ? `incl. ${stats.late} late` : null },
          { label: 'Missed', value: stats.absent, icon: FiX, tone: 'danger', note: stats.excused ? `${stats.excused} excused not counted` : null },
          { label: 'Attendance rate', value: stats.rate, suffix: '%', icon: FiBarChart2, tone: 'success' },
        ].map(s => (
          <StaggerItem key={s.label} className="stat-card ma-stat">
            <div className={`stat-icon ${s.tone}`}><s.icon /></div>
            <div className="stat-info">
              <div className="stat-num"><CountUp value={s.value} suffix={s.suffix || ''} /></div>
              <div className="stat-label">{s.label}</div>
              {s.note && <div className="ma-stat-note">{s.note}</div>}
            </div>
          </StaggerItem>
        ))}
      </Stagger>

      {/* Insights */}
      <div className="ma-insights">
        <Reveal variant="scale" className="panel ma-ring-panel">
          <div className="panel-body">
            <RateRing rate={stats.rate} />
            <dl className="ma-facts">
              <div>
                <dt>Current streak</dt>
                <dd><span className="num">{streak}</span> session{streak !== 1 ? 's' : ''} attended in a row</dd>
              </div>
              {latest && (
                <div>
                  <dt>Latest session</dt>
                  <dd>
                    {latest.sessionTitle || 'Session'} · <span className="num">{formatDate(latest.sessionDate, { month: 'short', day: 'numeric' })}</span>
                    {' '}<span className={`status-badge ${latest.status}`}>{STATUS[latest.status]?.label || '—'}</span>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </Reveal>
        <Reveal className="ma-trend-wrap" delay={0.1}>
          <MonthlyTrend records={records} />
        </Reveal>
      </div>

      {/* History */}
      <section className="panel" aria-labelledby="ma-history-title">
        <div className="panel-header">
          <h2 id="ma-history-title" className="panel-title">Attendance history</h2>
          <span className="panel-count">{filtered.length}</span>
        </div>
        <div className="ma-filters">
          <div className="chip-group" role="group" aria-label="Filter by status">
            {['all', 'present', 'late', 'absent', 'excused'].map(s => (
              <button key={s} type="button" className="chip" aria-pressed={status === s}
                onClick={() => { setStatus(s); setShown(PAGE); }}>
                {s === 'all' ? 'All' : STATUS[s].label}
              </button>
            ))}
          </div>
          <div className="ma-dates">
            <label className="ma-date">
              <span>From</span>
              <input type="date" className="form-input num" value={from} max={to || undefined}
                onChange={e => { setFrom(e.target.value); setShown(PAGE); }} />
            </label>
            <label className="ma-date">
              <span>To</span>
              <input type="date" className="form-input num" value={to} min={from || undefined}
                onChange={e => { setTo(e.target.value); setShown(PAGE); }} />
            </label>
            {anyFilter && (
              <button type="button" className="btn btn-tertiary btn-sm" onClick={() => { setStatus('all'); setFrom(''); setTo(''); }}>
                <FiX /> Clear
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="inline-empty"><FiCalendar /><p>No sessions match these filters.</p></div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="table-wrap ma-table">
              <table className="data-table">
                <thead>
                  <tr><th>Date</th><th>Session</th><th>Type</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {filtered.slice(0, shown).map(r => (
                    <tr key={r.id}>
                      <td className="cell-date">{formatDate(r.sessionDate)}</td>
                      <td className="cell-strong">{r.sessionTitle || '—'}</td>
                      <td className="cell-muted">{r.sessionType || '—'}</td>
                      <td><span className={`status-badge ${r.status}`}>{STATUS[r.status]?.label || '—'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="ma-cards">
              {filtered.slice(0, shown).map(r => {
                const Icon = STATUS[r.status]?.icon || FiCalendar;
                return (
                  <li key={r.id} className={`ma-record ${r.status}`}>
                    <span className="ma-record-icon" aria-hidden="true"><Icon /></span>
                    <div className="ma-record-text">
                      <p className="ma-record-title">{r.sessionTitle || 'Session'}</p>
                      <p className="ma-record-meta">
                        <span className="num">{formatDate(r.sessionDate)}</span>
                        {r.sessionType && <> · {r.sessionType}</>}
                      </p>
                    </div>
                    <span className={`status-badge ${r.status}`}>{STATUS[r.status]?.label || '—'}</span>
                  </li>
                );
              })}
            </ul>

            {filtered.length > shown && (
              <div className="ma-more">
                <button type="button" className="btn btn-secondary" onClick={() => setShown(n => n + PAGE)}>
                  Show more <span className="num">({filtered.length - shown})</span>
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────── */
export default function MemberAttendance() {
  const [user, setUser] = useState(undefined);
  // Link handling: 'none' | 'completing' | 'needEmail'
  const [linkState, setLinkState] = useState(() => {
    if (!isSignInWithEmailLink(auth, window.location.href)) return 'none';
    return window.localStorage.getItem(EMAIL_KEY) ? 'completing' : 'needEmail';
  });
  const [linkError, setLinkError] = useState('');
  const started = useRef(false);
  // The sign-in link is captured once so a mistyped email can be retried
  // after the address bar has been cleaned up.
  const linkHref = useRef(window.location.href);

  const [memberData, setMemberData] = useState(null);   // { uid, members, error }
  const [chosenId, setChosenId] = useState(null);
  const [recordData, setRecordData] = useState(null);   // { memberId, records, error }

  useEffect(() => onAuthStateChanged(auth, u => setUser(u || null)), []);

  const completeSignIn = (email) => {
    setLinkState('completing');
    setLinkError('');
    // Remove the one-time code from the address bar (and browser history)
    window.history.replaceState(null, '', '/attendance');
    signInWithEmailLink(auth, email, linkHref.current)
      .then(() => {
        window.localStorage.removeItem(EMAIL_KEY);
        setLinkState('none');
      })
      .catch(err => {
        // A remembered email that does not match is discarded
        window.localStorage.removeItem(EMAIL_KEY);
        const retryable = ['auth/invalid-email', 'auth/invalid-credential', 'auth/missing-email'].includes(err?.code);
        setLinkError(retryable
          ? 'That email does not match the one this link was sent to. Please enter the exact address you used.'
          : authMessage(err));
        setLinkState(retryable ? 'needEmail' : 'none');
      });
  };

  // Finish a sign-in link opened on the same device (email remembered)
  useEffect(() => {
    if (linkState !== 'completing' || started.current) return;
    started.current = true;
    completeSignIn(window.localStorage.getItem(EMAIL_KEY));
  }, [linkState]);

  // Member record(s) whose saved email is the verified sign-in email
  useEffect(() => {
    if (!user?.email) return undefined;
    let cancelled = false;
    getDocs(query(collection(db, 'members'), where('email', '==', user.email.toLowerCase())))
      .then(snap => {
        if (cancelled) return;
        setMemberData({ uid: user.uid, members: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[attendance] member lookup failed', err);
        setMemberData({ uid: user.uid, members: [], error: true });
      });
    return () => { cancelled = true; };
  }, [user]);

  const members = memberData?.uid === user?.uid ? memberData.members : null;
  const member = members
    ? (members.length === 1 ? members[0] : members.find(m => m.id === chosenId) || null)
    : null;

  // That member's records only
  useEffect(() => {
    if (!member) return undefined;
    let cancelled = false;
    getDocs(query(collection(db, 'attendanceRecords'), where('memberId', '==', member.id), orderBy('timestamp', 'desc')))
      .then(snap => {
        if (!cancelled) setRecordData({ memberId: member.id, records: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[attendance] records failed', err);
        setRecordData({ memberId: member.id, records: [], error: true });
      });
    return () => { cancelled = true; };
  }, [member?.id]);

  const records = recordData?.memberId === member?.id ? recordData : null;

  const handleSignOut = () => {
    setChosenId(null);
    setMemberData(null);
    setRecordData(null);
    signOut(auth);
  };

  /* What to show */
  let body;
  if (linkState === 'completing' || user === undefined) {
    body = <div className="ma-center"><MusicLoader /><p className="ma-card-text">{linkState === 'completing' ? 'Signing you in…' : 'Loading…'}</p></div>;
  } else if (linkState === 'needEmail') {
    body = <ConfirmEmail onConfirm={completeSignIn} error={linkError} busy={false} />;
  } else if (!user) {
    body = <SignIn initialError={linkError} />;
  } else if (!members) {
    body = <div className="ma-center"><MusicLoader /><p className="ma-card-text">Finding your member record…</p></div>;
  } else if (memberData.error) {
    body = (
      <div className="ma-center">
        <div className="notice notice-error" role="alert"><FiAlertCircle /> We could not load your record. Please try again later.</div>
        <button type="button" className="btn btn-secondary" onClick={handleSignOut}><FiLogOut /> Sign out</button>
      </div>
    );
  } else if (members.length === 0) {
    body = (
      <div className="ma-center">
        <div className="ma-sent-icon" aria-hidden="true"><FiMail /></div>
        <h2 className="ma-card-title">No member record for this email</h2>
        <p className="ma-card-text">
          You are signed in as <strong>{user.email}</strong>, but no choir member record uses this address.
          Ask a choir administrator to add it to your member details, then sign in again.
        </p>
        <button type="button" className="btn btn-secondary" onClick={handleSignOut}><FiLogOut /> Sign out</button>
      </div>
    );
  } else if (!member) {
    body = (
      <div className="form-stack">
        <div>
          <h2 className="ma-card-title">Choose your record</h2>
          <p className="ma-card-text">More than one member record uses <strong>{user.email}</strong>.</p>
        </div>
        <ul className="ma-choices">
          {members.map(m => (
            <li key={m.id}>
              <button type="button" className="ma-choice" onClick={() => setChosenId(m.id)}>
                <span className={`avatar voice-fill ${voiceKey(m.voicePart)}`} aria-hidden="true">{initials(m.name)}</span>
                <span className="ma-choice-text"><strong>{m.name}</strong><span>{m.voicePart}</span></span>
                <FiChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Signed in with a member selected: the full dashboard replaces the card
  const showDashboard = !body && member;

  return (
    <PageTransition className="att-portal-page ma-page">
      <div className="att-portal-hero">
        <GoldParticles count={12} />
        <MusicStaff className="att-portal-staff" tone="light" notes={4} />
        <div className="att-portal-header">
          <p className="att-portal-eyebrow">TUCASA TIA Mbeya Choir</p>
          <h1 className="att-portal-title">My Attendance</h1>
          <p className="att-portal-subtitle">
            {showDashboard ? 'Your personal attendance record.' : 'Sign in securely to see your personal attendance history.'}
          </p>
        </div>
      </div>

      {showDashboard ? (
        <div className="ma-shell">
          <motion.div
            className="ma-member"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className={`avatar lg voice-fill ${voiceKey(member.voicePart)}`} aria-hidden="true">{initials(member.name)}</div>
            <div className="ma-member-text">
              <h2 className="ma-member-name">{member.name}</h2>
              <div className="att-portal-member-meta">
                {member.voicePart && <span className={`voice-badge ${voiceKey(member.voicePart)}`}>{member.voicePart}</span>}
                {member.membershipId && <span className="num">{member.membershipId}</span>}
              </div>
            </div>
            <div className="ma-member-actions">
              {members.length > 1 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setChosenId(null)}>Switch record</button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleSignOut}><FiLogOut /> Sign out</button>
            </div>
          </motion.div>

          {!records ? (
            <div className="ma-center"><MusicLoader /><p className="ma-card-text">Loading your attendance…</p></div>
          ) : records.error ? (
            <div className="notice notice-error" role="alert"><FiAlertCircle /> Your attendance could not be loaded. Please try again later.</div>
          ) : records.records.length === 0 ? (
            <div className="panel"><div className="inline-empty"><FiCalendar /><p>No attendance has been recorded for you yet.</p></div></div>
          ) : (
            <Dashboard records={records.records} />
          )}
        </div>
      ) : (
        <div className="att-portal-card">{body}</div>
      )}
    </PageTransition>
  );
}
