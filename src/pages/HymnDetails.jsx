import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { doc, getDoc, collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { FiArrowLeft, FiCalendar, FiHeadphones, FiDownload, FiEye, FiImage, FiX, FiMaximize2, FiInfo, FiCheck } from 'react-icons/fi';
import { BsFilePdf } from 'react-icons/bs';
import { db } from '../firebase/config';
import AudioTrackCard from '../components/AudioTrackCard';
import ChoirPlayer from '../components/ChoirPlayer';
import { Loader } from '../components/Loader';
import EmptyState from '../components/EmptyState';
import MusicStaff from '../components/music/MusicStaff';
import Equalizer from '../components/music/Equalizer';
import { PulseDot, GoldParticles } from '../components/music/effects';
import { PageTransition, Reveal } from '../components/motion';
import { voiceKey, voiceLetter, voiceName } from '../utils/voice';
import '../styles/HymnDetails.css';

const EASE = [0.16, 1, 0.3, 1];
const VOICE_ORDER = ['soprano', 'alto', 'tenor', 'bass', 'default'];

async function triggerDownload(url, filename) {
  try {
    const res  = await fetch(url);
    const blob = await res.blob();
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(blob);
    a.download = filename || 'sheet-music';
    a.click();
    URL.revokeObjectURL(a.href);
    return 'saved';
  } catch {
    window.open(url, '_blank');
    return 'opened';
  }
}

function formatDate(ts) {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function HymnDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [hymn, setHymn] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tracksLoading, setTracksLoading] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  // 'idle' | 'loading' | 'saved' | 'opened'
  const [download, setDownload] = useState('idle');
  // Cross-component sync: incrementing stops the target group
  const [cardStopSignal,  setCardStopSignal]  = useState(0);
  const [choirStopSignal, setChoirStopSignal] = useState(0);
  // What is currently sounding, for the header: { id, label } or null
  const [nowPlaying, setNowPlaying] = useState(null);

  const closePreview = useCallback(() => setShowPreview(false), []);

  useEffect(() => {
    if (!showPreview) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closePreview(); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [showPreview, closePreview]);

  useEffect(() => {
    getDoc(doc(db, 'hymns', id)).then(snap => {
      if (snap.exists()) {
        setHymn({ id: snap.id, ...snap.data() });
      } else {
        navigate('/');
      }
      setLoading(false);
    }).catch(() => {
      setLoading(false);
      navigate('/');
    });
  }, [id, navigate]);

  useEffect(() => {
    const q = query(
      collection(db, 'audioTracks'),
      where('hymnId', '==', id),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(q, snap => {
      setTracks(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setTracksLoading(false);
    }, () => setTracksLoading(false));
    return unsub;
  }, [id]);

  const reportPlaying = useCallback((sourceId, label) => (isPlaying) => {
    setNowPlaying(cur => {
      if (isPlaying) return { id: sourceId, label };
      return cur?.id === sourceId ? null : cur;
    });
  }, []);

  // Voice parts that actually have a track, in SATB order
  const voices = useMemo(() => {
    const keys = [...new Set(tracks.map(t => voiceKey(t.title)))];
    return keys
      .sort((a, b) => VOICE_ORDER.indexOf(a) - VOICE_ORDER.indexOf(b))
      .map(key => {
        const sample = tracks.find(t => voiceKey(t.title) === key);
        return { key, letter: voiceLetter(sample.title), name: key === 'default' ? 'Other' : voiceName(sample.title) };
      });
  }, [tracks]);

  // Back to the library; if the hymn was opened directly, go to the library section
  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/#hymns');
  };

  const startDownload = async () => {
    setDownload('loading');
    const result = await triggerDownload(hymn.pdfUrl, hymn.pdfOriginalName || `${hymn.title} Sheet Music`);
    setDownload(result);
    setTimeout(() => setDownload('idle'), 2400);
  };

  if (loading) return <div className="hymn-details-page"><div className="container"><Loader text="Opening hymn…" /></div></div>;
  if (!hymn) return null;

  const isImage = ['jpg', 'jpeg', 'png'].includes((hymn.pdfFormat || '').toLowerCase());

  return (
    <PageTransition className="hymn-details-page">
      {/* ── Workspace header ─────────────────────────────────────────── */}
      <header className="hd-hero">
        <div className="light-rays hd-rays" aria-hidden="true" />
        <GoldParticles count={12} />
        <MusicStaff className="hd-staff" tone="light" notes={5} />

        <div className="container hd-hero-inner">
          <button type="button" className="btn btn-ghost-light btn-sm hd-back" onClick={goBack}>
            <FiArrowLeft /> Back to Library
          </button>

          <motion.div
            className="hd-hero-text"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: EASE, delay: 0.05 }}
          >
            <div className="hd-eyebrow-row">
              <p className="hd-eyebrow">TUCASA TIA Choir Library</p>
              <AnimatePresence>
                {nowPlaying && (
                  <motion.p
                    className="hd-now-playing"
                    role="status"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <PulseDot />
                    <Equalizer active />
                    <span>Now playing: <strong>{nowPlaying.label}</strong></span>
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            <h1 className="hd-title">{hymn.title}</h1>
            {hymn.description && <p className="hd-desc">{hymn.description}</p>}

            <ul className="hd-meta">
              {hymn.createdAt && (
                <li><FiCalendar aria-hidden="true" /> <span className="num">{formatDate(hymn.createdAt)}</span></li>
              )}
              <li>
                <FiHeadphones aria-hidden="true" />
                {tracksLoading
                  ? <span>Loading tracks…</span>
                  : <span><span className="num">{tracks.length}</span> voice track{tracks.length !== 1 ? 's' : ''}</span>}
              </li>
              {hymn.pdfUrl && (
                <li>{isImage ? <FiImage aria-hidden="true" /> : <BsFilePdf aria-hidden="true" />} Sheet music available</li>
              )}
            </ul>

            {voices.length > 0 && (
              <ul className="hd-voices" aria-label="Voice parts available">
                {voices.map((v, i) => (
                  <motion.li
                    key={v.key}
                    className={`hd-voice ${v.key}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: EASE, delay: 0.2 + i * 0.06 }}
                  >
                    <span className={`voice-tile voice-fill ${v.key}`} aria-hidden="true">{v.letter}</span>
                    {v.name}
                  </motion.li>
                ))}
              </ul>
            )}
          </motion.div>
        </div>
      </header>

      {/* ── Workspace body ───────────────────────────────────────────── */}
      <div className="container hd-body">
        <div className="hd-main">
          <section aria-labelledby="practice-heading">
            <div className="hd-section-head">
              <h2 id="practice-heading" className="section-label with-rule">Practice</h2>
            </div>

            {tracksLoading ? (
              <Loader text="Loading tracks..." />
            ) : tracks.length === 0 ? (
              <EmptyState
                icon="music"
                title="No tracks uploaded"
                text="No voice part tracks have been uploaded for this hymn yet."
              />
            ) : (
              <>
                {/* Choir Mix player — shown whenever there is at least one track */}
                <ChoirPlayer
                  key={tracks.map(t => t.id).join(',')}
                  tracks={tracks}
                  stopSignal={choirStopSignal}
                  stopOthers={() => setCardStopSignal(s => s + 1)}
                  onPlayingChange={reportPlaying('choir', 'Choir Mix')}
                />

                <h2 className="section-label with-rule hd-tracks-label">Individual Voice Parts</h2>
                <div className="tracks-grid">
                  {tracks.map((track, i) => (
                    <AudioTrackCard
                      key={track.id}
                      track={track}
                      index={i}
                      stopSignal={cardStopSignal}
                      onPlay={() => setChoirStopSignal(s => s + 1)}
                      onPlayingChange={reportPlaying(track.id, track.title)}
                    />
                  ))}
                </div>
              </>
            )}
          </section>
        </div>

        <aside className="hd-aside">
          <Reveal as="section" className="pdf-section" aria-labelledby="sheet-heading">
            <h2 id="sheet-heading" className="section-label with-rule">Sheet Music</h2>
            <div className={`pdf-card${hymn.pdfUrl ? '' : ' empty'}`}>
              <div className="pdf-card-top">
                <div className="pdf-icon-wrap" aria-hidden="true">
                  {isImage ? <FiImage /> : <BsFilePdf />}
                </div>
                <div className="pdf-info">
                  <p className="pdf-title">{hymn.title} — Sheet Music</p>
                  <p className="pdf-subtitle">
                    {hymn.pdfUrl
                      ? `${hymn.pdfOriginalName || 'Sheet music'} available`
                      : 'No sheet music uploaded yet'}
                  </p>
                </div>
              </div>
              {hymn.pdfUrl ? (
                <div className="pdf-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowPreview(true)}
                  >
                    <FiEye /> Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={startDownload}
                    disabled={download === 'loading'}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={download}
                        className="pdf-btn-label"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                      >
                        {download === 'loading' ? <><span className="spinner" /> Downloading…</>
                          : download === 'saved' ? <><FiCheck /> Downloaded</>
                          : download === 'opened' ? <><FiCheck /> Opened in new tab</>
                          : <><FiDownload /> Download</>}
                      </motion.span>
                    </AnimatePresence>
                  </button>
                </div>
              ) : (
                <p className="pdf-no-file">Not yet available</p>
              )}
            </div>
          </Reveal>

          <Reveal className="hd-note" delay={0.08}>
            <FiInfo aria-hidden="true" />
            <p>
              <strong>Note:</strong> These audio tracks are provided for learning purposes. Users are encouraged to download them for offline practice. If you find any issues with the audio quality, please contact our support team.
            </p>
          </Reveal>
        </aside>
      </div>

      {/* ── Sheet music preview modal ────────────────────────────────── */}
      <AnimatePresence>
        {showPreview && hymn.pdfUrl && (
          <motion.div
            className="sheet-preview-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.target === e.currentTarget && closePreview()}
          >
            <motion.div
              className="sheet-preview-modal"
              role="dialog"
              aria-modal="true"
              aria-label={`${hymn.title} sheet music preview`}
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.24, ease: EASE }}
            >
              <div className="sheet-preview-header">
                <div className="sheet-preview-header-left">
                  {isImage
                    ? <FiImage className="sheet-preview-type-icon" />
                    : <BsFilePdf className="sheet-preview-type-icon" />}
                  <span className="sheet-preview-title">{hymn.title} — Sheet Music</span>
                </div>
                <div className="sheet-preview-header-actions">
                  <a
                    href={hymn.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-icon btn-sm"
                    title="Open in new tab"
                    aria-label="Open in new tab"
                  >
                    <FiMaximize2 />
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary btn-icon btn-sm"
                    onClick={closePreview}
                    title="Close"
                    aria-label="Close preview"
                    autoFocus
                  >
                    <FiX />
                  </button>
                </div>
              </div>
              <div className="sheet-preview-body">
                {isImage ? (
                  <img
                    src={hymn.pdfUrl}
                    alt={`${hymn.title} Sheet Music`}
                    className="sheet-preview-img"
                  />
                ) : (
                  <iframe
                    src={hymn.pdfUrl}
                    className="sheet-preview-iframe"
                    title={`${hymn.title} Sheet Music`}
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
