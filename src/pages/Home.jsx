import { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import {
  FiArrowRight, FiArrowUpRight, FiCalendar, FiHeadphones, FiFileText, FiX, FiUsers, FiMusic,
} from 'react-icons/fi';
import { BsWhatsapp } from 'react-icons/bs';
import { db } from '../firebase/config';
import HymnCard from '../components/HymnCard';
import SearchBar from '../components/SearchBar';
import { SkeletonCard } from '../components/Loader';
import EmptyState from '../components/EmptyState';
import MusicStaff from '../components/music/MusicStaff';
import Equalizer from '../components/music/Equalizer';
import { GoldParticles, StaffDivider, ScrollIndicator, PulseDot } from '../components/music/effects';
import { Reveal, CountUp, Stagger, StaggerItem, TextReveal, Parallax } from '../components/motion';
import { voiceKey, voiceLetter } from '../utils/voice';
import '../styles/Home.css';

const VOICE_PARTS = ['Soprano', 'Alto', 'Tenor', 'Bass'];
const EASE = [0.16, 1, 0.3, 1];

const SORTS = {
  newest: { label: 'Newest first', fn: null },
  oldest: { label: 'Oldest first', fn: (a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0) },
  az:     { label: 'Title A–Z',    fn: (a, b) => (a.title || '').localeCompare(b.title || '') },
};

function useHymns() {
  const [hymns, setHymns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'hymns'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, async (snap) => {
      const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setHymns(list);
      setLoading(false);
    }, () => {
      setFailed(true);
      setLoading(false);
    });
    return unsub;
  }, []);

  return { hymns, loading, failed };
}

const fadeUp = (delay) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, ease: EASE, delay },
});

export default function Home() {
  const { hymns, loading, failed } = useHymns();
  const [search, setSearch] = useState('');
  const [onlyAudio, setOnlyAudio] = useState(false);
  const [onlySheet, setOnlySheet] = useState(false);
  const [sort, setSort] = useState('newest');
  const { hash } = useLocation();
  const deferredSearch = useDeferredValue(search);

  // Hymns load after the first scroll and push later sections down
  useEffect(() => {
    if (!loading && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [loading, hash]);

  const term = deferredSearch.trim().toLowerCase();

  const searched = useMemo(() => (
    term
      ? hymns.filter(h =>
          h.title?.toLowerCase().includes(term) ||
          h.description?.toLowerCase().includes(term))
      : hymns
  ), [hymns, term]);

  const filtered = useMemo(() => {
    const list = searched.filter(h =>
      (!onlyAudio || h.trackCount > 0) &&
      (!onlySheet || Boolean(h.pdfUrl)));
    const fn = SORTS[sort].fn;
    return fn ? [...list].sort(fn) : list;
  }, [searched, onlyAudio, onlySheet, sort]);

  const counts = useMemo(() => ({
    audio: searched.filter(h => h.trackCount > 0).length,
    sheet: searched.filter(h => h.pdfUrl).length,
  }), [searched]);

  const totalTracks = useMemo(() => hymns.reduce((s, h) => s + (h.trackCount || 0), 0), [hymns]);
  const recent = hymns.slice(0, 6);
  const anyFilter = Boolean(search) || onlyAudio || onlySheet;

  const clearAll = () => {
    setSearch('');
    setOnlyAudio(false);
    setOnlySheet(false);
  };

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="hero-section">
        <div className="hero-bg" aria-hidden="true">
          <div className="light-rays" />
          <div className="glow-orb gold hero-orb-a" />
          <div className="glow-orb blue hero-orb-b" />
          <GoldParticles />
        </div>
        <MusicStaff className="hero-staff" tone="light" />

        <div className="hero-content">
          <div className="hero-text">
            <motion.p className="hero-eyebrow" {...fadeUp(0)}>
              <Equalizer className="hero-eyebrow-eq" />
              TUCASA TIA Mbeya Choir
            </motion.p>

            <TextReveal
              as="h1"
              className="hero-title"
              text="Learn every hymn, one voice at a time."
              accent={['one', 'voice']}
              delay={0.1}
            />

            <motion.p className="hero-subtitle" {...fadeUp(0.55)}>
              A practice companion for sacred music. Explore our library and access guide tracks for every voice part.
            </motion.p>

            <motion.div className="hero-actions" {...fadeUp(0.65)}>
              <a href="#hymns" className="btn btn-gold hero-btn">
                Explore Library <FiArrowRight />
              </a>
              <Link to="/attendance" className="btn btn-ghost-light hero-btn">
                <FiCalendar /> My Attendance
              </Link>
            </motion.div>

            <motion.dl className="hero-stats" {...fadeUp(0.75)}>
              <div className="hero-stat">
                <dd className="hero-stat-num">{loading ? <span className="num">—</span> : <CountUp value={hymns.length} />}</dd>
                <dt className="hero-stat-label">Hymns</dt>
              </div>
              <div className="hero-stat">
                <dd className="hero-stat-num">{loading ? <span className="num">—</span> : <CountUp value={totalTracks} />}</dd>
                <dt className="hero-stat-label">Voice tracks</dt>
              </div>
              <div className="hero-stat">
                <dd className="hero-stat-num"><span className="num">{VOICE_PARTS.length}</span></dd>
                <dt className="hero-stat-label">Voice parts</dt>
              </div>
            </motion.dl>
          </div>

          <motion.div
            className="hero-visual"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.1 }}
          >
            <Parallax offset={24} className="hero-logo-frame">
              <span className="hero-logo-halo" aria-hidden="true" />
              <span className="hero-logo-ring" aria-hidden="true" />
              <span className="hero-logo-shine" aria-hidden="true" />
              <img
                className="hero-logo"
                src="/logo-480.jpg"
                alt="TUCASA TMC logo: a gold treble clef beside navy lettering"
                width="480"
                height="480"
                fetchPriority="high"
              />
            </Parallax>
            <ul className="hero-voices" aria-label="Voice parts">
              {VOICE_PARTS.map((part, i) => (
                <motion.li
                  key={part}
                  className="hero-voice"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: EASE, delay: 0.45 + i * 0.07 }}
                >
                  <span className={`voice-tile voice-fill ${voiceKey(part)}`} aria-hidden="true">{voiceLetter(part)}</span>
                  {part}
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </div>

        <ScrollIndicator href="#practice" />

        <svg className="hero-curve" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 60V28C240 4 480 0 720 18s480 34 720 10v32z" />
        </svg>
      </section>

      {/* ── How practice works ──────────────────────────────────────── */}
      <section className="practice-section" id="practice">
        <div className="container">
          <Reveal className="section-header section-header-center">
            <p className="section-label with-rule">Practise With Us</p>
            <h2 className="section-title">Everything you need to learn your part</h2>
          </Reveal>

          <Stagger as="ul" className="practice-grid" gap={0.1}>
            <StaggerItem as="li" className="practice-card practice-mix">
              <div className="practice-visual" aria-hidden="true">
                <span className="practice-bars">
                  {Array.from({ length: 14 }, (_, i) => (
                    <i key={i} style={{ '--i': i, height: `${30 + ((i * 37) % 60)}%` }} />
                  ))}
                </span>
              </div>
              <h3 className="practice-title"><FiUsers aria-hidden="true" /> Choir Mix</h3>
              <p className="practice-text">Play every voice together, or switch parts on and off to hear how yours fits the harmony.</p>
            </StaggerItem>

            <StaggerItem as="li" className="practice-card practice-voices">
              <div className="practice-visual" aria-hidden="true">
                {VOICE_PARTS.map((part, i) => (
                  <span key={part} className={`voice-tile voice-fill ${voiceKey(part)}`} style={{ '--i': i }}>
                    {voiceLetter(part)}
                  </span>
                ))}
              </div>
              <h3 className="practice-title"><FiHeadphones aria-hidden="true" /> Voice Parts</h3>
              <p className="practice-text">Soprano, alto, tenor and bass guide tracks, each with its own player and download.</p>
            </StaggerItem>

            <StaggerItem as="li" className="practice-card practice-sheet">
              <div className="practice-visual" aria-hidden="true">
                <span className="practice-page">
                  <i /><i /><i /><i /><i />
                  <FiMusic className="practice-page-note" />
                </span>
              </div>
              <h3 className="practice-title"><FiFileText aria-hidden="true" /> Sheet Music</h3>
              <p className="practice-text">Preview the score while you listen, or download it for offline rehearsal.</p>
            </StaggerItem>
          </Stagger>
        </div>
      </section>

      <StaffDivider className="home-divider" />

      {/* ── Recently added ──────────────────────────────────────────── */}
      {recent.length > 0 && (
        <section className="recently-added-section">
          <div className="container">
            <Reveal className="section-header section-header-row">
              <div>
                <p className="section-label with-rule">Recently Added</p>
                <h2 className="section-title">Latest Hymns</h2>
              </div>
              <a href="#hymns" className="btn btn-tertiary btn-sm">
                Full library <FiArrowRight />
              </a>
            </Reveal>
            <ol className="recently-list">
              {recent.map((hymn, i) => (
                <Reveal as="li" key={hymn.id} variant="left" y={12} delay={Math.min(i, 5) * 0.06}>
                  <Link to={`/hymn/${hymn.id}`} className="recently-card">
                    <span className="recently-card-num num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="recently-card-text">
                      <span className="recently-card-title">{hymn.title}</span>
                      <span className="recently-card-meta">
                        <span className="num">
                          {hymn.createdAt?.toDate?.()?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) || ''}
                        </span>
                        {hymn.trackCount > 0 && (
                          <span className="recently-card-tracks">
                            <FiHeadphones aria-hidden="true" /> <span className="num">{hymn.trackCount}</span>
                          </span>
                        )}
                      </span>
                    </span>
                    <FiArrowUpRight className="recently-card-arrow" aria-hidden="true" />
                  </Link>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* ── Hymn library ────────────────────────────────────────────── */}
      <section className="hymns-section" id="hymns">
        <MusicStaff className="hymns-staff" tone="dark" notes={4} />
        <div className="container">
          <Reveal className="section-header">
            <p className="section-label with-rule">Hymn Library</p>
            <h2 className="section-title">Sacred Collection</h2>
            <p className="section-subtitle">
              Browse our complete library of sacred hymns. Each comes with voice-part guide tracks and downloadable sheets.
            </p>
          </Reveal>

          <div className="library-toolbar">
            <SearchBar value={search} onChange={setSearch} placeholder="Search hymns by title or description..." />

            <div className="library-filters">
              <div className="chip-group" role="group" aria-label="Filter hymns">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={!onlyAudio && !onlySheet}
                  onClick={() => { setOnlyAudio(false); setOnlySheet(false); }}
                >
                  All <span className="chip-count">{searched.length}</span>
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={onlyAudio}
                  onClick={() => setOnlyAudio(v => !v)}
                >
                  <FiHeadphones aria-hidden="true" /> Voice tracks <span className="chip-count">{counts.audio}</span>
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={onlySheet}
                  onClick={() => setOnlySheet(v => !v)}
                >
                  <FiFileText aria-hidden="true" /> Sheet music <span className="chip-count">{counts.sheet}</span>
                </button>
              </div>

              <label className="library-sort">
                <span className="visually-hidden">Sort hymns</span>
                <select className="form-select" value={sort} onChange={e => setSort(e.target.value)}>
                  {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
                </select>
              </label>
            </div>
          </div>

          <div className="library-status">
            <span role="status">
              {loading ? 'Loading hymns…' : (
                <>
                  <span className="num">{filtered.length}</span>
                  {anyFilter && <> of <span className="num">{hymns.length}</span></>}
                  {' '}hymn{(anyFilter ? hymns.length : filtered.length) !== 1 ? 's' : ''}
                  {term && <> matching “{deferredSearch.trim()}”</>}
                </>
              )}
            </span>
            {anyFilter && (
              <button type="button" className="btn btn-tertiary btn-sm" onClick={clearAll}>
                <FiX /> Clear all
              </button>
            )}
          </div>

          {loading ? (
            <div className="hymns-grid">
              {[1, 2, 3, 4, 5, 6].map(i => <SkeletonCard key={i} />)}
            </div>
          ) : failed ? (
            <EmptyState
              icon="alert"
              title="Could not load hymns"
              text="Please check your connection and refresh the page."
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={anyFilter ? 'search' : 'music'}
              title={anyFilter ? 'No hymns found' : 'No hymns yet'}
              text={anyFilter
                ? (term ? `No results for "${deferredSearch.trim()}" with the current filters. Try a different search.` : 'No hymns match the selected filters.')
                : 'No hymns have been added to the library yet.'}
              action={anyFilter ? { label: 'Clear search and filters', onClick: clearAll } : null}
            />
          ) : (
            <div className="hymns-grid">
              {/* Layout animation is skipped for very long lists to stay smooth */}
              <AnimatePresence mode="popLayout" initial={false}>
                {filtered.map((hymn, i) => (
                  <HymnCard
                    key={hymn.id}
                    hymn={hymn}
                    index={i}
                    highlight={term}
                    animateLayout={filtered.length <= 60}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </section>

      {/* ── Attendance portal entry ─────────────────────────────────── */}
      <section className="attend-cta-section">
        <div className="container">
          <Reveal variant="scale" className="attend-cta">
            <GoldParticles count={10} />
            <div className="attend-cta-text">
              <p className="attend-cta-eyebrow"><PulseDot /> Member Portal</p>
              <h2 className="attend-cta-title">Check your attendance</h2>
              <p className="attend-cta-desc">
                Choir members can open their personal attendance history: sessions recorded, attended and missed.
              </p>
            </div>
            <Link to="/attendance" className="btn btn-gold attend-cta-btn">
              <FiCalendar /> Open My Attendance <FiArrowRight />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* ── Support ─────────────────────────────────────────────────── */}
      <section className="support-section" id="support">
        <div className="container">
          <Reveal className="support-card">
            <MusicStaff className="support-staff" tone="light" notes={3} />
            <div className="support-main">
              <p className="section-label with-rule support-label">Get Help</p>
              <h2 className="support-title">Need Help?</h2>
              <p className="support-text">
                If you have any questions or need further assistance, feel free to reach out to us directly.
              </p>
              <a
                href="https://wa.me/255755298196"
                target="_blank"
                rel="noreferrer"
                className="btn btn-gold"
              >
                <BsWhatsapp />
                Chat on WhatsApp
              </a>
            </div>

            <p className="support-note">
              <strong>Note:</strong> These audio tracks are provided for learning purposes. Users are encouraged to download them for offline practice. If you find any issues with the audio quality, please contact our support team.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
