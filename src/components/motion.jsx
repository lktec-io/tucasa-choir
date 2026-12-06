import { useEffect, useRef } from 'react';
import { motion, animate, useInView, useReducedMotion } from 'framer-motion';

const EASE = [0.16, 1, 0.3, 1];

const TAGS = {
  div: motion.div,
  section: motion.section,
  li: motion.li,
  header: motion.header,
  article: motion.article,
};

// Fades content up the first time it scrolls into view.
export function Reveal({ as = 'div', delay = 0, y = 18, children, ...rest }) {
  const Tag = TAGS[as] || motion.div;
  return (
    <Tag
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.55, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

// Route-level entrance. Short and never delays interaction.
export function PageTransition({ className = '', children }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

// Counts up to a real value once visible. Writes to the DOM directly so the
// animation does not re-render React on every frame.
export function CountUp({ value, className = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return undefined;
    if (reduce || value === 0) {
      el.textContent = String(value);
      return undefined;
    }
    const controls = animate(0, value, {
      duration: Math.min(1.6, 0.6 + value / 120),
      ease: EASE,
      onUpdate: v => { el.textContent = String(Math.round(v)); },
    });
    return () => controls.stop();
  }, [inView, value, reduce]);

  return <span ref={ref} className={`num ${className}`}>{reduce ? value : 0}</span>;
}
