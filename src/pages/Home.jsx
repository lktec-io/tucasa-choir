import { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import {
  FiArrowRight, FiArrowUpRight, FiCalendar, FiHeadphones, FiFileText, FiX, FiVideo,
} from 'react-icons/fi';
import { BsWhatsapp } from 'react-icons/bs';
import { db } from '../firebase/config';
import HymnCard from '../components/HymnCard';
import SearchBar from '../components/SearchBar';
import LessonCard from '../components/LessonCard';
import { SkeletonCard } from '../components/Loader';
import EmptyState from '../components/EmptyState';
import MusicStaff from '../components/music/MusicStaff';
import Equalizer from '../components/music/Equalizer';
import { GoldParticles, PulseDot } from '../components/music/effects';
import { Reveal, TextReveal } from '../components/motion';
import { usePublishedVideos } from '../hooks/usePublishedVideos';
import '../styles/Home.css';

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

  const { videos: lessons } = usePublishedVideos();
  const latestLessons = lessons.slice(0, 3);
  const recent = hymns.slice(0, 6);
  const anyFilter = Boolean(search) || onlyAudio || onlySheet;

  const clearAll = () => {
    setSearch('');
    setOnlyAudio(false);
    setOnlySheet(false);
  };

  return (
    <>
      {/* ── Hero: compact, so the hymns are reached quickly ─────────── */}
      <section className="hero-section hero-compact">
        <div className="hero-bg" aria-hidden="true">
          <div className="light-rays" />
          <div className="glow-orb gold hero-orb-a" />
          <GoldParticles count={10} />
        </div>
        <MusicStaff className="hero-staff" tone="light" notes={4} />

        <div className="hero-compact-inner">
          <motion.div
            className="hero-logo-frame hero-compact-logo"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, ease: EASE }}
          >
            <span className="hero-logo-halo" aria-hidden="true" />
            <span className="hero-logo-ring" aria-hidden="true" />
            <img
              className="hero-logo"
              src="/logo-480.jpg"
              alt="TUCASA TMC logo: a gold treble clef beside navy lettering"
              width="480"
              height="480"
              fetchPriority="high"
            />
          </motion.div>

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

            <motion.div className="hero-actions" {...fadeUp(0.4)}>
              <a href="#hymns" className="btn btn-gold hero-btn">
                Explore Library <FiArrowRight />
              </a>
              <Link to="/attendance" className="btn btn-ghost-light hero-btn">
                <FiCalendar /> My Attendance
              </Link>
              <Link to="/lessons" className="btn btn-ghost-light hero-btn">
                <FiVideo /> Lessons
              </Link>
            </motion.div>
          </div>
        </div>

        <svg className="hero-curve" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 60V28C240 4 480 0 720 18s480 34 720 10v32z" />
        </svg>
      </section>

      {/* ── Hymn library ────────────────────────────────────────────── */}
      <section className="hymns-section hymns-first" id="hymns">
        <MusicStaff className="hymns-staff" tone="dark" notes={4} />
        <div className="container">
          <div className="section-header">
            <p className="section-label with-rule">Hymn Library</p>
            <h2 className="section-title">Sacred Collection</h2>
          </div>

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

      {/* ── Music lessons (published teaching videos) ──────────────── */}
      {latestLessons.length > 0 && (
        <section className="home-lessons-section" id="lessons" aria-labelledby="home-lessons-title">
          <div className="container">
            <Reveal className="section-header section-header-row">
              <div>
                <p className="section-label with-rule">Masomo ya Muziki</p>
                <h2 id="home-lessons-title" className="section-title">Music Lessons</h2>
              </div>
              <Link to="/lessons" className="btn btn-tertiary btn-sm">
                All lessons <span className="num">({lessons.length})</span> <FiArrowRight />
              </Link>
            </Reveal>
            <div className="lessons-grid">
              {latestLessons.map(v => <LessonCard key={v.id} video={v} />)}
            </div>
          </div>
        </section>
      )}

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
