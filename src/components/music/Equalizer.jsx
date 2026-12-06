/* Small animated equalizer. Bars move only while `active` is true
   (i.e. audio is actually playing) and rest at a static height otherwise. */
export default function Equalizer({ active = false, bars = 4, className = '' }) {
  return (
    <span className={`eq${active ? ' is-active' : ''} ${className}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => <i key={i} />)}
    </span>
  );
}
