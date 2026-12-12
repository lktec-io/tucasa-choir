import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FiSun, FiMoon, FiMenu, FiX, FiArrowRight, FiShield } from 'react-icons/fi';
import '../styles/Navbar.css';

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/#hymns', label: 'Hymns' },
  { to: '/lessons', label: 'Lessons' },
  { to: '/attendance', label: 'My Attendance' },
  { to: '/#support', label: 'Support' },
];

const EASE = [0.16, 1, 0.3, 1];

export default function Navbar({ theme, onToggleTheme }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const current = location.pathname + location.hash;

  // Close the menu whenever the route changes (state derived during render)
  const [lastKey, setLastKey] = useState(location.key);
  if (lastKey !== location.key) {
    setLastKey(location.key);
    setMenuOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    const onResize = () => { if (window.innerWidth > 768) setMenuOpen(false); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  const isActive = (to) => current === to;

  return (
    <header className={`navbar${scrolled || menuOpen ? ' scrolled' : ''}`}>
      <div className="navbar-inner">
        <Link to="/" className="navbar-logo" aria-label="TUCASA TIA Mbeya Choir, home">
          <img className="navbar-logo-img" src="/logo-96.jpg" alt="" width="40" height="40" />
          <span className="navbar-logo-text">
            <span className="navbar-logo-title">TUCASA TIA Mbeya</span>
            <span className="navbar-logo-subtitle">Choir Hymns Library</span>
          </span>
        </Link>

        <nav className="navbar-links" aria-label="Main">
          {LINKS.map(link => (
            <Link
              key={link.to}
              to={link.to}
              className={`navbar-link${isActive(link.to) ? ' active' : ''}`}
              aria-current={isActive(link.to) ? 'page' : undefined}
            >
              {link.label}
              {isActive(link.to) && (
                <motion.span
                  layoutId="nav-indicator"
                  className="navbar-link-indicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
            </Link>
          ))}
        </nav>

        <div className="navbar-actions">
          {/* Admin sign-in is reachable here so installed-app users never need to type /admin */}
          <Link to="/admin" className="navbar-admin" title="Admin login">
            <FiShield aria-hidden="true" />
            <span>Admin</span>
          </Link>

          <button
            type="button"
            className="btn btn-secondary btn-icon navbar-theme-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <FiSun /> : <FiMoon />}
          </button>

          <Link to="/#hymns" className="btn btn-gold navbar-cta">
            Open Library <FiArrowRight />
          </Link>

          <button
            type="button"
            className="btn btn-secondary btn-icon navbar-menu-btn"
            onClick={() => setMenuOpen(v => !v)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            {menuOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              className="mobile-menu-backdrop"
              onClick={() => setMenuOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              aria-hidden="true"
            />
            <motion.nav
              id="mobile-menu"
              className="mobile-menu"
              aria-label="Mobile"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: EASE }}
            >
              {LINKS.map((link, i) => (
                <motion.div
                  key={link.to}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.28, ease: EASE, delay: 0.04 + i * 0.045 }}
                >
                  <Link
                    to={link.to}
                    className={`mobile-menu-link${isActive(link.to) ? ' active' : ''}`}
                    aria-current={isActive(link.to) ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="mobile-menu-index num">{String(i + 1).padStart(2, '0')}</span>
                    {link.label}
                  </Link>
                </motion.div>
              ))}
              <motion.div
                className="mobile-menu-footer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3, delay: 0.25 }}
              >
                <Link to="/#hymns" className="btn btn-gold btn-block" onClick={() => setMenuOpen(false)}>
                  Open Library <FiArrowRight />
                </Link>
                <button type="button" className="btn btn-secondary btn-block" onClick={onToggleTheme}>
                  {theme === 'dark' ? <><FiSun /> Light theme</> : <><FiMoon /> Dark theme</>}
                </button>
                <Link to="/admin" className="mobile-menu-admin" onClick={() => setMenuOpen(false)}>
                  <FiShield aria-hidden="true" /> Admin login
                </Link>
              </motion.div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
