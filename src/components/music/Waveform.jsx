import { useMemo } from 'react';

/* Stylised waveform. Bar heights are decorative (seeded from the track id so
   each track keeps the same shape); the filled portion reflects the real
   playback position. Children, normally the seek <input type="range">, are
   laid over the bars so the waveform itself is the seek control. */

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeHeights(seed, count) {
  let s = hash(String(seed)) || 1;
  const rand = () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 1000) / 1000;
  };
  const phase = rand() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const wave = Math.abs(Math.sin(i * 0.42 + phase) * 0.55 + Math.sin(i * 0.13 + phase * 2) * 0.45);
    return Math.min(1, 0.22 + wave * 0.6 + rand() * 0.22).toFixed(3);
  });
}

export default function Waveform({ seed = '', bars = 48, progress = 0, active = false, className = '', children }) {
  const heights = useMemo(() => makeHeights(seed, bars), [seed, bars]);
  const played = Math.round(Math.max(0, Math.min(1, progress)) * bars);

  return (
    <div className={`waveform${active ? ' is-active' : ''} ${className}`}>
      <div className="waveform-bars" aria-hidden="true">
        {heights.map((h, i) => (
          <span
            key={i}
            className={i < played ? 'played' : undefined}
            style={{ '--h': h, animationDelay: `${(i % 9) * -0.11}s` }}
          />
        ))}
      </div>
      {children}
    </div>
  );
}
