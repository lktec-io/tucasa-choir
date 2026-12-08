import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  onAuthStateChanged, sendSignInLinkToEmail, isSignInWithEmailLink,
  signInWithEmailLink, signOut,
} from 'firebase/auth';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  FiMail, FiSearch, FiLogOut, FiAlertCircle, FiCheckCircle, FiX, FiClock,
  FiFileText, FiCalendar, FiBarChart2, FiChevronRight, FiShield, FiInbox,
  FiRefreshCw, FiLock, FiMusic, FiWifiOff,
} from 'react-icons/fi';
import { auth, db } from '../firebase/config';
import { SECURE_ATTENDANCE } from '../config/access';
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_SECONDS = 30;

function authMessage(err) {
  switch (err?.code) {
    case 'auth/invalid-email': return 'That email address does not look right. Please check it.';
    case 'auth/missing-email': return 'Please enter your email address.';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code': return 'This sign-in link is invalid, has expired or was already used. Request a new one below.';
    case 'auth/invalid-credential': return 'This sign-in link was sent to a different email. Enter the email you used to request it.';
    case 'auth/user-disabled': return 'This account has been disabled. Please contact a choir administrator.';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded': return 'Too many sign-in emails were requested. Please wait a while and try again.';
    case 'auth/network-request-failed': return 'Network connection problem. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-continue-uri':
    case 'auth/unauthorized-domain':
    case 'auth/invalid-continue-uri': return 'Member sign-in is not switched on for this site yet. Please contact a choir administrator.';
    default: return 'Something went wrong while signing you in. Please try again.';
  }
}

/* Errors that mean the Firebase project is not set up for member sign-in
   yet. Members get a friendly message; the technical detail tells a choir
   administrator exactly what to change. */
const SETUP_ISSUES = {
  'auth/operation-not-allowed':
    'Firebase Console → Authentication → Sign-in method → Email/Password: turn on "Email link (passwordless sign-in)".',
  'auth/unauthorized-continue-uri':
    `Firebase Console → Authentication → Settings → Authorized domains: add ${window.location.hostname}.`,
  'auth/unauthorized-domain':
    `Firebase Console → Authentication → Settings → Authorized domains: add ${window.location.hostname}.`,
  'auth/invalid-continue-uri':
    `Firebase Console → Authentication → Settings → Authorized domains: add ${window.location.hostname}.`,
  'permission-denied':
    'Publish the approved firestore.rules (Firestore Database → Rules). Members can read their own records only under those rules.',
};

function SetupDetails({ code }) {
  if (!SETUP_ISSUES[code]) return null;
  return (
    <details className="ma-tech">
      <summary>Technical details for choir administrators</summary>
      <p><code>{code}</code></p>
      <p>{SETUP_ISSUES[code]}</p>
    </details>
  );
}

// Firestore failures after sign-in
function dataMessage(err, what) {
  switch (err?.code) {
    case 'permission-denied': return `Access denied. Your ${what} cannot be shown to this account. If this is your own record, the attendance portal may still be being set up; please contact a choir administrator.`;
    case 'unavailable': return 'Network connection problem. Check your internet connection and try again.';
    case 'unauthenticated': return 'Unable to verify your account. Please sign out and sign in again.';
    default: return `Your ${what} is temporarily unavailable. Please try again later.`;
  }
}

// Technical detail for debugging: error code and stage only. Never logs
// emails, member data, tokens or sign-in link codes.
function logError(stage, err) {
  console.error(`[attendance] ${stage} failed:`, err?.code || err?.name || 'unknown-error');
}

/* ── Sign-in ───────────────────────────────────────────────────────── */
const STEPS = ['Enter your email', 'Open the link', 'See your record'];

function Steps({ current }) {
  return (
    <ol className="ma-steps" aria-label="How sign-in works">
      {STEPS.map((label, i) => (
        <li key={label} className={`ma-step${i < current ? ' done' : ''}${i === current ? ' current' : ''}`}
          aria-current={i === current ? 'step' : undefined}>
          <span className="ma-step-num num" aria-hidden="true">{i < current ? <FiCheckCircle /> : i + 1}</span>
          <span className="ma-step-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft(n => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
}

function SignIn({ initialError = '', initialCode = '', notice = '' }) {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState(initialError);
  const [errorCode, setErrorCode] = useState(initialCode);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useCountdown();

  const value = email.trim().toLowerCase();
  const invalid = value !== '' && !EMAIL_RE.test(value);

  const send = async (address) => {
    setSending(true);
    setError('');
    setErrorCode('');
    try {
      await sendSignInLinkToEmail(auth, address, {
        url: `${window.location.origin}/attendance`,
        handleCodeInApp: true,
      });
      window.localStorage.setItem(EMAIL_KEY, address);
      setCooldown(RESEND_SECONDS);
      return true;
    } catch (err) {
      logError('send-link', err);
      setError(authMessage(err));
      setErrorCode(err?.code || '');
      return false;
    } finally {
      setSending(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!value || invalid) return;
    if (await send(value)) { setSentTo(value); setResent(false); }
  };

  const resend = async () => {
    if (cooldown > 0 || sending) return;
    if (await send(sentTo)) setResent(true);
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
          <Steps current={1} />
          <div className="ma-sent-icon" aria-hidden="true"><FiInbox /></div>
          <h2 className="ma-card-title">Check your inbox</h2>
          <p className="ma-card-text" role="status">
            If <strong>{sentTo}</strong> is saved on a choir member record, a sign-in link is on its way.
          </p>
          <ol className="ma-howto">
            <li>Open the email from the choir. It usually arrives within a minute.</li>
            <li>Tap <strong>Sign in</strong> in the email, on <strong>this device and browser</strong>.</li>
            <li>Your attendance opens here automatically.</li>
          </ol>
          <p className="ma-hint">Not there? Check your Spam or Promotions folder. The link works once and expires after a short time.</p>
          {error && <div className="notice notice-error" role="alert"><FiAlertCircle /> {error}</div>}
          <SetupDetails code={errorCode} />
          {resent && !error && <div className="notice notice-success" role="status"><FiCheckCircle /> A new link has been sent. Use the newest email.</div>}
          <div className="ma-sent-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={resend} disabled={cooldown > 0 || sending}>
              {sending
                ? <><span className="spinner" /> Sending…</>
                : cooldown > 0
                  ? <><FiRefreshCw /> Resend link in <span className="num">{cooldown}s</span></>
                  : <><FiRefreshCw /> Resend link</>}
            </button>
            <button type="button" className="btn btn-secondary btn-block"
              onClick={() => { setSentTo(''); setEmail(''); setTouched(false); setError(''); }}>
              Use a different email
            </button>
          </div>
        </motion.div>
      ) : (
        <motion.form
          key="form"
          className="form-stack"
          onSubmit={submit}
          noValidate
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25 }}
        >
          <Steps current={0} />
          {notice && <div className="notice notice-info" role="status"><FiClock aria-hidden="true" /> {notice}</div>}
          <div>
            <h2 className="ma-card-title">Find my attendance</h2>
            <p className="ma-card-text">
              Search with the email address the choir has on file for you. We will send a secure one-time link to that inbox, so only you can open your record. No password needed.
            </p>
          </div>
          <div className="form-group" role="search" aria-label="Find my attendance">
            <label className="form-label" htmlFor="ma-email">Your email address</label>
            <div className="form-input-wrap ma-search">
              <FiSearch className="form-input-icon" aria-hidden="true" />
              <input
                id="ma-email"
                type="email"
                className={`form-input with-icon ma-search-input${touched && (invalid || !value) ? ' is-invalid' : ''}`}
                placeholder="name@example.com"
                autoComplete="email"
                inputMode="email"
                enterKeyHint="send"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={e => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={touched && (invalid || !value) ? true : undefined}
                aria-describedby={`ma-email-hint${touched && (invalid || !value) ? ' ma-email-error' : ''}`}
              />
              {email && (
                <button type="button" className="ma-search-clear" aria-label="Clear email address" title="Clear"
                  onClick={() => { setEmail(''); setTouched(false); setError(''); setErrorCode(''); document.getElementById('ma-email')?.focus(); }}>
                  <FiX aria-hidden="true" />
                </button>
              )}
            </div>
            <p id="ma-email-hint" className="ma-hint">
              For privacy, records cannot be searched by name or member ID. Your email proves the record is yours.
            </p>
            {touched && !value && <p id="ma-email-error" className="form-error">Please enter your email address.</p>}
            {touched && invalid && <p id="ma-email-error" className="form-error">Please enter a valid email address, like name@example.com.</p>}
          </div>
          {error && <div className="notice notice-error" role="alert"><FiAlertCircle /> {error}</div>}
          <SetupDetails code={errorCode} />
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={sending}>
            {sending ? <><span className="spinner" /> Sending link…</> : <><FiMail /> Verify by email</>}
          </button>
          <p className="ma-privacy"><FiShield aria-hidden="true" /> Only you can see your attendance. Nothing about any member is shown until their email is verified.</p>
        </motion.form>
      )}
    </AnimatePresence>
  );
}

/* Opening the link on a different device or browser: ask for the email
   again, which Firebase checks against the link. */
function ConfirmEmail({ onConfirm, error }) {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const value = email.trim().toLowerCase();
  const invalid = !EMAIL_RE.test(value);
  return (
    <form className="form-stack" noValidate
      onSubmit={e => { e.preventDefault(); setTouched(true); if (!invalid) onConfirm(value); }}>
      <Steps current={1} />
      <div>
        <h2 className="ma-card-title">Confirm your email</h2>
        <p className="ma-card-text">For your security, please re-enter the email address this sign-in link was sent to.</p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="ma-confirm">Email address</label>
        <div className="form-input-wrap">
          <FiMail className="form-input-icon" aria-hidden="true" />
          <input id="ma-confirm" type="email" className={`form-input with-icon${touched && invalid ? ' is-invalid' : ''}`}
            autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
            value={email} onChange={e => setEmail(e.target.value)} onBlur={() => setTouched(true)}
            aria-invalid={touched && invalid ? true : undefined}
            aria-describedby={touched && invalid ? 'ma-confirm-error' : undefined} />
        </div>
        {touched && invalid && <p id="ma-confirm-error" className="form-error">Please enter a valid email address.</p>}
      </div>
      {error && <div className="notice notice-error" role="alert"><FiAlertCircle /> {error}</div>}
      <button type="submit" className="btn btn-primary btn-block btn-lg">Continue</button>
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

  // Same rules as the original portal: present and late count as attended,
  // absent is missed, and the rate is attended out of all recorded sessions.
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
          { label: 'Late', value: stats.late, icon: FiClock, tone: 'warning' },
          { label: 'Excused', value: stats.excused, icon: FiFileText, tone: 'info' },
          { label: 'Missed', value: stats.absent, icon: FiX, tone: 'danger' },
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
function Hero({ subtitle }) {
  return (
    <div className="att-portal-hero">
      <GoldParticles count={12} />
      <MusicStaff className="att-portal-staff" tone="light" notes={4} />
      <div className="att-portal-header">
        <p className="att-portal-eyebrow">TUCASA TIA Mbeya Choir</p>
        <h1 className="att-portal-title">My Attendance</h1>
        <p className="att-portal-subtitle">{subtitle}</p>
      </div>
    </div>
  );
}

// What members can expect, shown beside the sign-in card on larger screens
function Assurances() {
  return (
    <aside className="ma-assure" aria-label="About member sign-in">
      <div className="ma-assure-item">
        <span className="ma-assure-icon" aria-hidden="true"><FiLock /></span>
        <div>
          <h3>Private to you</h3>
          <p>Only the member whose email is on file can open their attendance.</p>
        </div>
      </div>
      <div className="ma-assure-item">
        <span className="ma-assure-icon" aria-hidden="true"><FiMail /></span>
        <div>
          <h3>No password to remember</h3>
          <p>Each sign-in uses a one-time link sent to your email.</p>
        </div>
      </div>
      <div className="ma-assure-item">
        <span className="ma-assure-icon" aria-hidden="true"><FiMusic /></span>
        <div>
          <h3>Your full record</h3>
          <p>Sessions attended, late, excused and missed, with your monthly trend.</p>
        </div>
      </div>
    </aside>
  );
}

/* Shown only when the portal is deliberately switched off with
   VITE_SECURE_ATTENDANCE=false (maintenance).
   No authentication or database request is made here. */
function PortalClosed() {
  return (
    <PageTransition className="att-portal-page ma-page">
      <Hero subtitle="Your personal attendance record, available to choir members only." />
      <div className="ma-landing">
        <div className="att-portal-card">
          <div className="ma-center">
            <div className="ma-sent-icon" aria-hidden="true"><FiCalendar /></div>
            <h2 className="ma-card-title">Attendance sign-in is temporarily unavailable</h2>
            <p className="ma-card-text">
              The member attendance portal is paused for maintenance. Your records are safe and private.
              Please try again later, or ask a choir administrator about your attendance.
            </p>
            <a href="/" className="btn btn-secondary"><FiMusic /> Browse the hymn library</a>
          </div>
        </div>
        <Assurances />
      </div>
    </PageTransition>
  );
}

function Notice({ icon: Icon = FiAlertCircle, title, children, onSignOut, onRetry, code }) {
  return (
    <div className="ma-center">
      <div className="ma-sent-icon is-alert" aria-hidden="true"><Icon /></div>
      <h2 className="ma-card-title">{title}</h2>
      <p className="ma-card-text" role="alert">{children}</p>
      <div className="ma-notice-actions">
        {onRetry && <button type="button" className="btn btn-primary" onClick={onRetry}><FiRefreshCw /> Try again</button>}
        {onSignOut && <button type="button" className="btn btn-secondary" onClick={onSignOut}><FiLogOut /> Sign out</button>}
      </div>
      <SetupDetails code={code} />
    </div>
  );
}

function Portal() {
  const [user, setUser] = useState(undefined);
  // Link handling: 'none' | 'completing' | 'needEmail'
  const [linkState, setLinkState] = useState(() => {
    if (!isSignInWithEmailLink(auth, window.location.href)) return 'none';
    return window.localStorage.getItem(EMAIL_KEY) ? 'completing' : 'needEmail';
  });
  const [linkError, setLinkError] = useState('');
  const [linkCode, setLinkCode] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const hadUser = useRef(false);
  const signingOut = useRef(false);
  const started = useRef(false);
  // The sign-in link is captured once so a mistyped email can be retried
  // after the address bar has been cleaned up.
  const linkHref = useRef(window.location.href);

  const [memberData, setMemberData] = useState(null);   // { uid, members, error }
  const [chosenId, setChosenId] = useState(null);
  const [recordData, setRecordData] = useState(null);   // { memberId, records, error }
  const [reload, setReload] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);

  // A session that ends without the member signing out here (expired,
  // revoked, or signed out in another tab) is explained, not silent.
  useEffect(() => onAuthStateChanged(auth, u => {
    if (!u && hadUser.current && !signingOut.current) {
      setSessionNotice('Your session has ended. Please verify your email again to view your attendance.');
    }
    if (u) setSessionNotice('');
    hadUser.current = Boolean(u);
    signingOut.current = false;
    setUser(u || null);
  }), []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const completeSignIn = (email) => {
    // Any attempt (remembered email or typed in) stops the automatic one
    // below from also firing, so two sign-ins never race each other.
    started.current = true;
    setLinkState('completing');
    setLinkError('');
    setLinkCode('');
    // Remove the one-time code from the address bar (and browser history)
    window.history.replaceState(null, '', '/attendance');
    signInWithEmailLink(auth, email, linkHref.current)
      .then(() => {
        window.localStorage.removeItem(EMAIL_KEY);
        setLinkState('none');
      })
      .catch(err => {
        logError('complete-link', err);
        // A remembered email that does not match is discarded
        window.localStorage.removeItem(EMAIL_KEY);
        const retryable = ['auth/invalid-email', 'auth/invalid-credential', 'auth/missing-email'].includes(err?.code);
        setLinkError(retryable
          ? 'That email does not match the one this link was sent to. Please enter the exact address you used.'
          : authMessage(err));
        setLinkCode(retryable ? '' : err?.code || '');
        setLinkState(retryable ? 'needEmail' : 'none');
      });
  };

  // Finish a sign-in link opened on the same device (email remembered)
  useEffect(() => {
    if (linkState !== 'completing' || started.current) return;
    completeSignIn(window.localStorage.getItem(EMAIL_KEY));
  }, [linkState]);

  // Only accounts with a proven email may look up member records. The rules
  // enforce this too; checking here gives a clear message instead of an error.
  const verified = Boolean(user?.email && user.emailVerified);

  // Member record(s) whose saved email is the verified sign-in email.
  // Runs only after Firebase reports a signed-in, verified user.
  useEffect(() => {
    if (!verified) return undefined;
    let cancelled = false;
    getDocs(query(collection(db, 'members'), where('email', '==', user.email.toLowerCase())))
      .then(snap => {
        if (cancelled) return;
        setMemberData({ uid: user.uid, members: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      })
      .catch(err => {
        if (cancelled) return;
        logError('member-lookup', err);
        setMemberData({ uid: user.uid, members: [], error: dataMessage(err, 'member record'), code: err?.code || '' });
      });
    return () => { cancelled = true; };
  }, [user, verified, reload]);

  // Only results fetched for the current user count (both sides may be undefined)
  const members = memberData && user && memberData.uid === user.uid ? memberData.members : null;
  const member = members
    ? (members.length === 1 ? members[0] : members.find(m => m.id === chosenId) || null)
    : null;

  // That member's records only. No orderBy: sorting happens in the browser,
  // so the query needs no composite index and records missing a timestamp
  // are still included.
  useEffect(() => {
    if (!member) return undefined;
    let cancelled = false;
    getDocs(query(collection(db, 'attendanceRecords'), where('memberId', '==', member.id)))
      .then(snap => {
        if (!cancelled) setRecordData({ memberId: member.id, records: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      })
      .catch(err => {
        if (cancelled) return;
        logError('records', err);
        setRecordData({ memberId: member.id, records: [], error: dataMessage(err, 'attendance information'), code: err?.code || '' });
      });
    return () => { cancelled = true; };
  }, [member?.id, reload]);

  const records = recordData && member && recordData.memberId === member.id ? recordData : null;

  const handleSignOut = () => {
    setChosenId(null);
    setMemberData(null);
    setRecordData(null);
    setSessionNotice('');
    signingOut.current = true;
    signOut(auth);
  };

  const retry = () => {
    setMemberData(null);
    setRecordData(null);
    setReload(n => n + 1);
  };

  /* What to show */
  let body;
  if (linkState === 'completing' || user === undefined) {
    body = <div className="ma-center"><MusicLoader /><p className="ma-card-text" role="status">{linkState === 'completing' ? 'Verifying your sign-in link…' : 'Loading…'}</p></div>;
  } else if (linkState === 'needEmail') {
    body = <ConfirmEmail onConfirm={completeSignIn} error={linkError} />;
  } else if (!user) {
    body = <SignIn initialError={linkError} initialCode={linkCode} notice={sessionNotice} />;
  } else if (!verified) {
    body = (
      <Notice icon={FiShield} title="Unable to verify your account" onSignOut={handleSignOut}>
        You are signed in with an account whose email address has not been verified. Sign out, then use the
        sign-in link sent to your email to view your attendance.
      </Notice>
    );
  } else if (!members) {
    body = <div className="ma-center"><MusicLoader /><p className="ma-card-text" role="status">Finding your member record…</p></div>;
  } else if (memberData.error) {
    body = (
      <Notice icon={online ? FiAlertCircle : FiWifiOff} title={online ? 'We could not load your record' : 'You are offline'}
        onRetry={retry} onSignOut={handleSignOut} code={online ? memberData.code : ''}>
        {online ? memberData.error : 'Attendance needs an internet connection. Reconnect, then try again.'}
      </Notice>
    );
  } else if (members.length === 0) {
    body = (
      <Notice icon={FiMail} title="No matching member record" onSignOut={handleSignOut}>
        You are signed in as <strong>{user.email}</strong>, but no choir member record uses this address.
        Ask a choir administrator to add it to your member details, then sign in again.
      </Notice>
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
  const signInScreen = !user && linkState === 'none';

  return (
    <PageTransition className="att-portal-page ma-page">
      <Hero subtitle={showDashboard ? 'Your personal attendance record.' : 'Sign in securely to see your personal attendance history.'} />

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
            <div className="ma-center"><MusicLoader /><p className="ma-card-text" role="status">Loading your attendance…</p></div>
          ) : records.error ? (
            <div className="panel"><div className="panel-body">
              <Notice icon={online ? FiAlertCircle : FiWifiOff} title={online ? 'Attendance information temporarily unavailable' : 'You are offline'} onRetry={retry} code={online ? records.code : ''}>
                {online ? records.error : 'Attendance needs an internet connection. Reconnect, then try again.'}
              </Notice>
            </div></div>
          ) : records.records.length === 0 ? (
            <div className="panel"><div className="inline-empty"><FiCalendar /><p>No attendance has been recorded for you yet. Your sessions will appear here once an administrator records them.</p></div></div>
          ) : (
            <Dashboard records={records.records} />
          )}
        </div>
      ) : (
        <div className={`ma-landing${signInScreen ? '' : ' single'}`}>
          <div className="att-portal-card">{body}</div>
          {signInScreen && <Assurances />}
        </div>
      )}
    </PageTransition>
  );
}

export default function MemberAttendance() {
  return SECURE_ATTENDANCE ? <Portal /> : <PortalClosed />;
}
