import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiSearch, FiAlertCircle, FiCheckCircle, FiX, FiClock, FiFileText, FiCalendar,
  FiBarChart2, FiChevronRight, FiShield, FiRefreshCw, FiLock, FiMusic, FiWifiOff,
  FiUsers, FiArrowLeft,
} from 'react-icons/fi';
import { ATTENDANCE_PORTAL } from '../config/access';
import { searchMemberNames, fetchMemberAttendance } from '../services/attendanceLookup';
import { voiceKey } from '../utils/voice';
import MusicStaff from '../components/music/MusicStaff';
import { GoldParticles, MusicLoader } from '../components/music/effects';
import { PageTransition, Reveal, CountUp, Stagger, StaggerItem } from '../components/motion';
import '../styles/Attendance.css';
import '../styles/MemberAttendance.css';

/*
  My Attendance: a simple name lookup, no sign-in.

  1. The member types their name and searches.
  2. Matching members are listed with only their name, voice part and
     member ID, so people with the same name can tell their record apart.
  3. Choosing a record shows that member's attendance summary and history.

  All of it goes through our Netlify Function (server side). The browser
  never reads the private members or attendanceRecords collections, phone
  numbers and email addresses are never sent to it, and the Firestore
  security rules stay closed to the public.
*/

const STATUS = {
  present: { label: 'Present', icon: FiCheckCircle },
  late:    { label: 'Late',    icon: FiClock },
  absent:  { label: 'Absent',  icon: FiX },
  excused: { label: 'Excused', icon: FiFileText },
};
const PAGE = 15;
const SELECTED_KEY = 'tmc.attendanceMember';   // this tab only (sessionStorage)

function initials(name = '') {
  return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

function formatDate(d, opts = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!d) return '—';
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-US', opts);
}

function readSelected() {
  try { return window.sessionStorage.getItem(SELECTED_KEY) || ''; } catch { return ''; }
}
function writeSelected(id) {
  try {
    if (id) window.sessionStorage.setItem(SELECTED_KEY, id);
    else window.sessionStorage.removeItem(SELECTED_KEY);
  } catch { /* storage unavailable */ }
}

// Friendly text for each failure. Technical details go to administrators only.
function lookupMessage(err) {
  switch (err?.code) {
    case 'offline': return 'You are offline. Attendance needs an internet connection; reconnect and try again.';
    case 'network': return 'Network connection problem. Check your internet connection and try again.';
    case 'rate-limited': return `Too many searches in a short time. Please wait ${err.retryAfter ? `${Math.ceil(err.retryAfter / 60)} minute${err.retryAfter > 60 ? 's' : ''}` : 'a few minutes'} and try again.`;
    case 'not-found': return 'This member record is no longer available. Please search again.';
    case 'not-configured':
    case 'unavailable': return 'My Attendance is not available right now. Please try again later or ask a choir administrator.';
    default: return 'Attendance information is temporarily unavailable. Please try again.';
  }
}

const SETUP_ISSUES = {
  'not-configured': 'Netlify → Site configuration → Environment variables: add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY from a Firebase service account key (Functions scope), then redeploy.',
  unavailable: 'The member-attendance Netlify Function did not answer. Check that netlify/functions was deployed (Netlify → Logs → Functions).',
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

/* ── Steps ─────────────────────────────────────────────────────────── */
const STEPS = ['Enter your name', 'Choose your name', 'See your record'];

function Steps({ current }) {
  return (
    <ol className="ma-steps" aria-label="How it works">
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

/* ── Search ────────────────────────────────────────────────────────── */
function NameSearch({ onSelect, initialNotice = '' }) {
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [outcome, setOutcome] = useState(null);   // { query, result, members } | { error }
  const inputRef = useRef(null);
  const resultsRef = useRef(null);

  const letters = name.replace(/[^\p{L}\p{N}]/gu, '').length;
  const tooShort = letters < 3;

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (tooShort || searching) return;
    setSearching(true);
    setOutcome(null);
    try {
      const data = await searchMemberNames(name.trim());
      setOutcome({ query: name.trim(), result: data.result, members: data.members || [] });
    } catch (err) {
      console.error('[attendance] search failed:', err?.code || 'error');
      setOutcome({ error: err });
    } finally {
      setSearching(false);
      // Move screen readers and small screens to the answer
      setTimeout(() => resultsRef.current?.focus({ preventScroll: false }), 0);
    }
  };

  const clear = () => {
    setName(''); setTouched(false); setOutcome(null);
    inputRef.current?.focus();
  };

  const members = outcome?.members || [];

  return (
    <div className="form-stack">
      <Steps current={members.length ? 1 : 0} />
      {initialNotice && <div className="notice notice-info" role="status"><FiClock aria-hidden="true" /> {initialNotice}</div>}
      <div>
        <h2 className="ma-card-title">Find my attendance</h2>
        <p className="ma-card-text">Type your name as the choir has it, then choose your name from the list.</p>
      </div>

      <form className="form-stack" role="search" aria-label="Find my attendance" onSubmit={submit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor="ma-name">Your name</label>
          <div className="form-input-wrap ma-search">
            <FiSearch className="form-input-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              id="ma-name"
              type="search"
              className={`form-input with-icon ma-search-input${touched && tooShort ? ' is-invalid' : ''}`}
              placeholder="e.g. John Mwakalinga"
              autoComplete="name"
              enterKeyHint="search"
              maxLength={80}
              value={name}
              onChange={e => { setName(e.target.value); if (outcome?.error) setOutcome(null); }}
              aria-invalid={touched && tooShort ? true : undefined}
              aria-describedby={`ma-name-hint${touched && tooShort ? ' ma-name-error' : ''}`}
            />
            {name && (
              <button type="button" className="ma-search-clear" aria-label="Clear name" title="Clear" onClick={clear}>
                <FiX aria-hidden="true" />
              </button>
            )}
          </div>
          <p id="ma-name-hint" className="ma-hint">Your first name, last name, or both. At least 3 letters.</p>
          {touched && tooShort && <p id="ma-name-error" className="form-error">Please type at least 3 letters of your name.</p>}
        </div>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={searching}>
          {searching ? <><span className="spinner" /> Searching…</> : <><FiSearch /> Search</>}
        </button>
      </form>

      <div ref={resultsRef} tabIndex={-1} className="ma-results" aria-live="polite">
        {outcome?.error && (
          <>
            <div className="notice notice-error" role="alert">{outcome.error.code === 'offline' ? <FiWifiOff /> : <FiAlertCircle />} {lookupMessage(outcome.error)}</div>
            <SetupDetails code={outcome.error.code} />
          </>
        )}
        {outcome?.result === 'too-many' && (
          <div className="notice notice-info" role="status"><FiUsers /> Many members match “{outcome.query}”. Please type more of your name, for example your first and last name.</div>
        )}
        {outcome?.result === 'too-short' && (
          <div className="notice notice-info" role="status"><FiAlertCircle /> Please type at least 3 letters of your name.</div>
        )}
        {outcome?.result === 'ok' && members.length === 0 && (
          <div className="notice notice-info" role="status">
            <FiSearch /> No member named “{outcome.query}” was found. Check the spelling, try only your first or last name, or ask a choir administrator.
          </div>
        )}
        {members.length > 0 && (
          <div className="form-stack">
            <p className="ma-results-title">
              <span className="num">{members.length}</span> {members.length === 1 ? 'member matches' : 'members match'}. Choose your name:
            </p>
            <ul className="ma-choices">
              {members.map(m => (
                <li key={m.id}>
                  <button type="button" className="ma-choice" onClick={() => onSelect(m)}>
                    <span className={`avatar voice-fill ${voiceKey(m.voicePart)}`} aria-hidden="true">{initials(m.name)}</span>
                    <span className="ma-choice-text">
                      <strong>{m.name}</strong>
                      <span>{[m.voicePart, m.membershipId].filter(Boolean).join(' · ') || 'Choir member'}</span>
                    </span>
                    <FiChevronRight aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="ma-hint">Two members with the same name? Use the voice part and member ID to find yours.</p>
          </div>
        )}
      </div>

      <p className="ma-privacy"><FiShield aria-hidden="true" /> Search shows only names, voice parts and member IDs. Phone numbers and email addresses are never shown.</p>
    </div>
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

function Assurances() {
  return (
    <aside className="ma-assure" aria-label="About My Attendance">
      <div className="ma-assure-item">
        <span className="ma-assure-icon" aria-hidden="true"><FiSearch /></span>
        <div>
          <h3>Search by name</h3>
          <p>No account, password or email needed. Type your name and choose it.</p>
        </div>
      </div>
      <div className="ma-assure-item">
        <span className="ma-assure-icon" aria-hidden="true"><FiLock /></span>
        <div>
          <h3>Contact details stay private</h3>
          <p>Phone numbers and email addresses are never shown on this page.</p>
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

/* Shown only when the lookup is paused with VITE_ATTENDANCE_PORTAL=false */
function PortalClosed() {
  return (
    <PageTransition className="att-portal-page ma-page">
      <Hero subtitle="Your personal attendance record." />
      <div className="ma-landing single">
        <div className="att-portal-card">
          <div className="ma-center">
            <div className="ma-sent-icon" aria-hidden="true"><FiCalendar /></div>
            <h2 className="ma-card-title">My Attendance is temporarily unavailable</h2>
            <p className="ma-card-text">
              The attendance page is paused for maintenance. Your records are safe.
              Please try again later, or ask a choir administrator about your attendance.
            </p>
            <a href="/" className="btn btn-secondary"><FiMusic /> Browse the hymn library</a>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

function Notice({ icon: Icon = FiAlertCircle, title, children, onRetry, onBack, code }) {
  return (
    <div className="ma-center">
      <div className="ma-sent-icon is-alert" aria-hidden="true"><Icon /></div>
      <h2 className="ma-card-title">{title}</h2>
      <p className="ma-card-text" role="alert">{children}</p>
      <div className="ma-notice-actions">
        {onRetry && <button type="button" className="btn btn-primary" onClick={onRetry}><FiRefreshCw /> Try again</button>}
        {onBack && <button type="button" className="btn btn-secondary" onClick={onBack}><FiSearch /> Search again</button>}
      </div>
      <SetupDetails code={code} />
    </div>
  );
}

function Portal() {
  // The chosen member: { id, name, voicePart, membershipId }, or only { id }
  // after a refresh (restored from this tab's sessionStorage)
  const [selected, setSelected] = useState(() => { const id = readSelected(); return id ? { id } : null; });
  const [data, setData] = useState(null);       // { memberId, member, records } | { memberId, error }
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!selected) return undefined;
    let cancelled = false;
    fetchMemberAttendance(selected.id)
      .then(res => { if (!cancelled) setData({ memberId: selected.id, member: res.member, records: res.records || [] }); })
      .catch(err => {
        if (cancelled) return;
        console.error('[attendance] records failed:', err?.code || 'error');
        if (err?.code === 'not-found') {
          writeSelected('');
          setSelected(null);
          setNotice('That member record is no longer available. Please search again.');
          return;
        }
        setData({ memberId: selected.id, error: err });
      });
    return () => { cancelled = true; };
  }, [selected, reload]);

  const choose = (m) => {
    writeSelected(m.id);
    setNotice('');
    setData(null);
    setSelected(m);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const searchAgain = () => {
    writeSelected('');
    setSelected(null);
    setData(null);
  };

  const retry = () => { setData(null); setReload(n => n + 1); };

  const current = data && selected && data.memberId === selected.id ? data : null;
  const member = current?.member || (selected?.name ? selected : null);

  if (!selected) {
    return (
      <PageTransition className="att-portal-page ma-page">
        <Hero subtitle="Search your name to see your attendance history." />
        <div className="ma-landing">
          <div className="att-portal-card"><NameSearch onSelect={choose} initialNotice={notice} /></div>
          <Assurances />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="att-portal-page ma-page">
      <Hero subtitle="Your personal attendance record." />
      <div className="ma-shell">
        <motion.div
          className="ma-member"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className={`avatar lg voice-fill ${voiceKey(member?.voicePart)}`} aria-hidden="true">{initials(member?.name || '')}</div>
          <div className="ma-member-text">
            <h2 className="ma-member-name">{member?.name || 'Loading…'}</h2>
            <div className="att-portal-member-meta">
              {member?.voicePart && <span className={`voice-badge ${voiceKey(member.voicePart)}`}>{member.voicePart}</span>}
              {member?.membershipId && <span className="num">{member.membershipId}</span>}
            </div>
          </div>
          <div className="ma-member-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={searchAgain}>
              <FiArrowLeft /> Not you? Search again
            </button>
          </div>
        </motion.div>

        <AnimatePresence mode="wait">
          {!current ? (
            <motion.div key="loading" className="ma-center" exit={{ opacity: 0 }}>
              <MusicLoader /><p className="ma-card-text" role="status">Loading attendance…</p>
            </motion.div>
          ) : current.error ? (
            <div key="error" className="panel"><div className="panel-body">
              <Notice icon={current.error.code === 'offline' ? FiWifiOff : FiAlertCircle}
                title={current.error.code === 'offline' ? 'You are offline' : 'Attendance information temporarily unavailable'}
                onRetry={retry} onBack={searchAgain} code={current.error.code}>
                {lookupMessage(current.error)}
              </Notice>
            </div></div>
          ) : current.records.length === 0 ? (
            <div key="empty" className="panel"><div className="inline-empty"><FiCalendar /><p>No attendance has been recorded for this member yet. Sessions will appear here once an administrator records them.</p></div></div>
          ) : (
            <motion.div key="dash" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <Dashboard records={current.records} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </PageTransition>
  );
}

export default function MemberAttendance() {
  return ATTENDANCE_PORTAL ? <Portal /> : <PortalClosed />;
}