import { useRef } from 'react';
import { useOnScreen } from '../../hooks/useOnScreen';

/* Decorative five-line staff with notes drifting upward. Purely visual:
   hidden from assistive tech and paused whenever it is off screen. */

function EighthNote() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor">
      <ellipse cx="8.5" cy="18" rx="4.4" ry="3.3" transform="rotate(-22 8.5 18)" />
      <rect x="11.6" y="3" width="1.7" height="15" rx="0.8" />
      <path d="M13.3 3c.4 3 5.2 4.3 5.2 8.8 0 1.4-.4 2.5-1.1 3.4.2-.8.3-1.5.3-2.2 0-2.9-2.6-4.4-4.4-5.2z" />
    </svg>
  );
}

function BeamedNotes() {
  return (
    <svg viewBox="0 0 28 24" width="1.15em" height="1em" fill="currentColor">
      <ellipse cx="6" cy="19" rx="4" ry="3" transform="rotate(-22 6 19)" />
      <ellipse cx="21" cy="16.5" rx="4" ry="3" transform="rotate(-22 21 16.5)" />
      <rect x="8.9" y="4.5" width="1.6" height="14.5" rx="0.8" />
      <rect x="23.9" y="2" width="1.6" height="14.5" rx="0.8" />
      <path d="M8.9 4.5 25.5 2v3.4L8.9 7.9z" />
    </svg>
  );
}

const NOTES = [
  { x: 6,  delay: 0,   dur: 11, size: 1.0, beamed: false, gold: false },
  { x: 18, delay: 3.5, dur: 13, size: 0.8, beamed: true,  gold: true  },
  { x: 31, delay: 7,   dur: 12, size: 1.1, beamed: false, gold: false },
  { x: 47, delay: 1.5, dur: 14, size: 0.9, beamed: false, gold: true  },
  { x: 62, delay: 5,   dur: 12, size: 1.0, beamed: true,  gold: false },
  { x: 76, delay: 9,   dur: 13, size: 0.85, beamed: false, gold: false },
  { x: 90, delay: 2.5, dur: 11, size: 1.05, beamed: false, gold: true  },
];

function staffPath(i) {
  const y = 14 + i * 18;
  return `M0 ${y} C 220 ${y - 14}, 420 ${y + 16}, 640 ${y} S 1000 ${y - 12}, 1200 ${y + 4}`;
}

export default function MusicStaff({ className = '', notes = NOTES.length, tone = 'light' }) {
  const ref = useRef(null);
  const visible = useOnScreen(ref);

  return (
    <div
      ref={ref}
      className={`music-staff tone-${tone}${visible ? '' : ' is-paused'} ${className}`}
      aria-hidden="true"
    >
      <svg className="music-staff-lines" viewBox="0 0 1200 100" preserveAspectRatio="none">
        {[0, 1, 2, 3, 4].map(i => <path key={i} d={staffPath(i)} />)}
      </svg>
      {NOTES.slice(0, notes).map((n, i) => (
        <span
          key={i}
          className={`music-note${n.gold ? ' gold' : ''}`}
          style={{
            left: `${n.x}%`,
            fontSize: `${n.size * 22}px`,
            animationDelay: `${n.delay}s`,
            animationDuration: `${n.dur}s`,
          }}
        >
          {n.beamed ? <BeamedNotes /> : <EighthNote />}
        </span>
      ))}
    </div>
  );
}
