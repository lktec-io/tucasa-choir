import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiX, FiArrowUpRight } from 'react-icons/fi';
import { Stagger, StaggerItem } from './motion';
import '../styles/Leadership.css';

/*
  Ready-to-use leadership presentation. It is intentionally NOT rendered
  anywhere yet: no real leadership data exists in the project, and names,
  photos or roles must never be invented. Pass real data when available:

    <LeadershipGrid leaders={[
      { id, name, role, term?, photoUrl?, bio? },
    ]} />

  Renders nothing when `leaders` is empty.
*/

function initials(name = '') {
  return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

function Portrait({ leader, size = 'md' }) {
  return leader.photoUrl ? (
    <img className={`leader-photo ${size}`} src={leader.photoUrl} alt="" loading="lazy" />
  ) : (
    <span className={`leader-monogram ${size}`} aria-hidden="true">{initials(leader.name)}</span>
  );
}

function LeaderModal({ leader, onClose }) {
  const closeRef = useRef(null);
  const returnFocus = useRef(document.activeElement);

  useEffect(() => {
    const opener = returnFocus.current;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  return (
    <motion.div
      className="modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        className="modal-box leader-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leader-modal-name"
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      >
        <button ref={closeRef} type="button" className="btn btn-secondary btn-icon btn-sm leader-modal-close" onClick={onClose} aria-label="Close profile">
          <FiX />
        </button>
        <div className="leader-modal-head">
          <Portrait leader={leader} size="lg" />
          <div>
            <h2 id="leader-modal-name" className="leader-name">{leader.name}</h2>
            <p className="leader-role">{leader.role}</p>
            {leader.term && <p className="leader-term num">{leader.term}</p>}
          </div>
        </div>
        {leader.bio && <div className="modal-body"><p className="leader-bio">{leader.bio}</p></div>}
      </motion.div>
    </motion.div>
  );
}

export default function LeadershipGrid({ leaders = [] }) {
  const [open, setOpen] = useState(null);
  if (!leaders.length) return null;

  return (
    <>
      <Stagger as="ul" className="leader-grid" gap={0.08}>
        {leaders.map(leader => (
          <StaggerItem as="li" key={leader.id || leader.name} className="leader-card">
            <div className="leader-portrait-wrap">
              <Portrait leader={leader} />
            </div>
            <h3 className="leader-name">{leader.name}</h3>
            <p className="leader-role">{leader.role}</p>
            {leader.term && <p className="leader-term num">{leader.term}</p>}
            {leader.bio && (
              <button type="button" className="btn btn-tertiary btn-sm leader-more" onClick={() => setOpen(leader)}>
                View profile <FiArrowUpRight />
              </button>
            )}
          </StaggerItem>
        ))}
      </Stagger>
      <AnimatePresence>
        {open && <LeaderModal leader={open} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </>
  );
}
