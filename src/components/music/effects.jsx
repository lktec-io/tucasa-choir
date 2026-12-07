import { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiPlay, FiPause } from 'react-icons/fi';
import { useOnScreen } from '../../hooks/useOnScreen';

const EASE = [0.16, 1, 0.3, 1];

/* ── Gold light particles ───────────────────────────────────────────
   Deterministic positions so server/client and re-renders agree.
   CSS-only animation, paused while off screen. */
const PARTICLES = Array.from({ length: 22 }, (_, i) => {
  const r = (n) => ((Math.sin((i + 1) * n) + 1) / 2);
  return {
    left: `${(r(12.9898) * 100).toFixed(1)}%`,
    top: `${(r(78.233) * 100).toFixed(1)}%`,
    size: 2 + Math.round(r(3.7) * 3),
    delay: `${(r(5.1) * -12).toFixed(2)}s`,
    dur: `${(9 + r(9.3) * 9).toFixed(2)}s`,
  };
});

export function GoldParticles({ count = PARTICLES.length, className = '' }) {
  const ref = useRef(null);
  const visible = useOnScreen(ref);
  return (
    <div ref={ref} className={`gold-particles${visible ? '' : ' is-paused'} ${className}`} aria-hidden="true">
      {PARTICLES.slice(0, count).map((p, i) => (
        <span
          key={i}
          style={{
            left: p.left, top: p.top, width: p.size, height: p.size,
            animationDelay: p.delay, animationDuration: p.dur,
          }}
        />
      ))}
    </div>
  );
}

/* ── Staff divider: five lines draw across, then a clef appears ────── */
export function StaffDivider({ className = '' }) {
  return (
    <div className={`staff-divider ${className}`} aria-hidden="true">
      <svg viewBox="0 0 600 44" preserveAspectRatio="none">
        {[0, 1, 2, 3, 4].map(i => (
          <motion.line
            key={i}
            x1="0" x2="600" y1={4 + i * 9} y2={4 + i * 9}
            initial={{ pathLength: 0, opacity: 0 }}
            whileInView={{ pathLength: 1, opacity: 1 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ duration: 1.1, ease: EASE, delay: i * 0.08 }}
          />
        ))}
      </svg>
      <motion.span
        className="staff-divider-clef"
        initial={{ opacity: 0, scale: 0.6, rotate: -12 }}
        whileInView={{ opacity: 1, scale: 1, rotate: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.7, ease: EASE, delay: 0.5 }}
      >
        <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor">
          <ellipse cx="8.5" cy="18" rx="4.4" ry="3.3" transform="rotate(-22 8.5 18)" />
          <rect x="11.6" y="3" width="1.7" height="15" rx="0.8" />
          <path d="M13.3 3c.4 3 5.2 4.3 5.2 8.8 0 1.4-.4 2.5-1.1 3.4.2-.8.3-1.5.3-2.2 0-2.9-2.6-4.4-4.4-5.2z" />
        </svg>
      </motion.span>
    </div>
  );
}

/* ── Scroll cue under the hero ───────────────────────────────────── */
export function ScrollIndicator({ href, label = 'Scroll to explore' }) {
  return (
    <motion.a
      href={href}
      className="scroll-indicator"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE, delay: 1.1 }}
    >
      <span className="scroll-indicator-mouse" aria-hidden="true"><span /></span>
      <span className="scroll-indicator-label">{label}</span>
    </motion.a>
  );
}

/* ── Pulse: concentric rings, used beside "now playing" ──────────── */
export function PulseDot({ active = true, className = '' }) {
  return <span className={`pulse-dot${active ? ' is-active' : ''} ${className}`} aria-hidden="true" />;
}

/* ── Play/Pause icon that morphs between states ──────────────────── */
export function PlayPauseIcon({ playing }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={playing ? 'pause' : 'play'}
        className="play-pause-icon"
        initial={{ opacity: 0, scale: 0.5, rotate: playing ? -90 : 90 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        exit={{ opacity: 0, scale: 0.5 }}
        transition={{ duration: 0.16, ease: EASE }}
      >
        {playing ? <FiPause /> : <FiPlay className="play-icon-offset" />}
      </motion.span>
    </AnimatePresence>
  );
}

/* ── Loading indicator: three notes bobbing in sequence ──────────── */
export function MusicLoader({ className = '' }) {
  return (
    <span className={`music-loader ${className}`} aria-hidden="true">
      {[0, 1, 2].map(i => (
        <svg key={i} viewBox="0 0 24 24" fill="currentColor">
          <ellipse cx="8.5" cy="18" rx="4.4" ry="3.3" transform="rotate(-22 8.5 18)" />
          <rect x="11.6" y="3" width="1.7" height="15" rx="0.8" />
        </svg>
      ))}
    </span>
  );
}
