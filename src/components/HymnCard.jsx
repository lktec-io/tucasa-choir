import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiMusic, FiArrowRight, FiHeadphones, FiFileText } from 'react-icons/fi';
import '../styles/HymnCard.css';

function formatDate(ts) {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// Wraps occurrences of the (lower-cased) search term in <mark>
function Highlight({ text = '', term }) {
  if (!term) return text;
  const lower = text.toLowerCase();
  const parts = [];
  let from = 0;
  let at = lower.indexOf(term);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(<mark key={at}>{text.slice(at, at + term.length)}</mark>);
    from = at + term.length;
    at = lower.indexOf(term, from);
  }
  parts.push(text.slice(from));
  return parts;
}

// `ref` is forwarded so AnimatePresence (popLayout) can measure the card
export default function HymnCard({ hymn, index = 0, highlight = '', animateLayout = false, ref }) {
  const tracks = hymn.trackCount || 0;

  return (
    <motion.article
      ref={ref}
      layout={animateLayout ? 'position' : false}
      className="hymn-card"
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
      whileHover={{ y: -3, transition: { duration: 0.2 } }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 8) * 0.035 }}
    >
      <div className="hymn-card-header">
        <div className="hymn-card-icon" aria-hidden="true">
          <FiMusic />
        </div>
        <div className="hymn-card-badges">
          {tracks > 0 && (
            <span className="badge badge-audio">
              <FiHeadphones aria-hidden="true" />
              <span className="num">{tracks}</span> track{tracks !== 1 ? 's' : ''}
            </span>
          )}
          {hymn.pdfUrl && (
            <span className="badge badge-pdf">
              <FiFileText aria-hidden="true" /> Sheet music
            </span>
          )}
        </div>
      </div>

      <h3 className="hymn-card-title">
        <Link to={`/hymn/${hymn.id}`} className="hymn-card-link">
          <Highlight text={hymn.title} term={highlight} />
        </Link>
      </h3>

      {hymn.description && (
        <p className="hymn-card-desc"><Highlight text={hymn.description} term={highlight} /></p>
      )}

      <div className="hymn-card-footer">
        <span className="hymn-card-date num">{formatDate(hymn.createdAt)}</span>
        <span className="hymn-card-open" aria-hidden="true">
          {tracks > 0 ? 'Listen' : 'Open'} <FiArrowRight />
        </span>
      </div>
    </motion.article>
  );
}
