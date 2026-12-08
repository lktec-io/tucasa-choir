import { Fragment, useEffect, useRef } from 'react';
import {
  motion, animate, useInView, useReducedMotion, useScroll, useTransform,
} from 'framer-motion';

/* Shared motion vocabulary. One easing curve and a small set of durations
   keep the choreography consistent across the site. */
const EASE = [0.16, 1, 0.3, 1];
const DURATION = { fast: 0.2, base: 0.45, slow: 0.7 };

const TAGS = {
  div: motion.div,
  section: motion.section,
  li: motion.li,
  ul: motion.ul,
  ol: motion.ol,
  header: motion.header,
  article: motion.article,
  p: motion.p,
};

const VARIANTS = {
  up:    (d) => ({ hidden: { opacity: 0, y: d },  show: { opacity: 1, y: 0 } }),
  down:  (d) => ({ hidden: { opacity: 0, y: -d }, show: { opacity: 1, y: 0 } }),
  left:  (d) => ({ hidden: { opacity: 0, x: -d * 1.6 }, show: { opacity: 1, x: 0 } }),
  right: (d) => ({ hidden: { opacity: 0, x: d * 1.6 },  show: { opacity: 1, x: 0 } }),
  scale: ()  => ({ hidden: { opacity: 0, scale: 0.94 }, show: { opacity: 1, scale: 1 } }),
  fade:  ()  => ({ hidden: { opacity: 0 }, show: { opacity: 1 } }),
  // Image/panel reveal: a soft wipe from the bottom edge
  wipe:  ()  => ({
    hidden: { opacity: 0, clipPath: 'inset(0 0 100% 0)' },
    show:   { opacity: 1, clipPath: 'inset(0 0 0% 0)' },
  }),
};

const VIEWPORT = { once: true, margin: '0px 0px -60px 0px' };

// Animates its content the first time it scrolls into view.
export function Reveal({ as = 'div', variant = 'up', delay = 0, y = 18, duration = DURATION.slow, children, ...rest }) {
  const Tag = TAGS[as] || motion.div;
  return (
    <Tag
      variants={VARIANTS[variant](y)}
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}
      transition={{ duration, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

// A group whose <StaggerItem> children enter one after another on scroll.
export function Stagger({ as = 'div', gap = 0.07, delay = 0, children, ...rest }) {
  const Tag = TAGS[as] || motion.div;
  return (
    <Tag
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function StaggerItem({ as = 'div', variant = 'up', y = 18, children, ...rest }) {
  const Tag = TAGS[as] || motion.div;
  return (
    <Tag variants={VARIANTS[variant](y)} transition={{ duration: DURATION.slow, ease: EASE }} {...rest}>
      {children}
    </Tag>
  );
}

// Headline reveal: each word rises out of a clipped line. Pass `accent`
// words (exact matches) to colour them. Screen readers get the plain text.
export function TextReveal({ text, as: Tag = 'h1', className = '', delay = 0, accent = [], stagger = 0.06 }) {
  const words = text.split(' ');
  return (
    <Tag className={`text-reveal ${className}`} aria-label={text}>
      {words.map((word, i) => (
        // The space must sit outside the inline-block word, or browsers drop it
        <Fragment key={i}>
          <span className="text-reveal-word" aria-hidden="true">
            <motion.span
              className={`text-reveal-inner${accent.includes(word.replace(/[.,!?]/g, '')) ? ' accent' : ''}`}
              initial={{ y: '110%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              transition={{ duration: 0.8, ease: EASE, delay: delay + i * stagger }}
            >
              {word}
            </motion.span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </Tag>
  );
}

// Gentle scroll parallax. Disabled for reduced motion.
export function Parallax({ offset = 40, className = '', children }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [offset, -offset]);
  return (
    <motion.div ref={ref} className={className} style={{ y }}>
      {children}
    </motion.div>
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
export function CountUp({ value, suffix = '', className = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return undefined;
    if (reduce || value === 0) {
      el.textContent = `${value}${suffix}`;
      return undefined;
    }
    const controls = animate(0, value, {
      duration: Math.min(1.6, 0.6 + value / 120),
      ease: EASE,
      onUpdate: v => { el.textContent = `${Math.round(v)}${suffix}`; },
    });
    return () => controls.stop();
  }, [inView, value, suffix, reduce]);

  return <span ref={ref} className={`num ${className}`}>{reduce ? `${value}${suffix}` : `0${suffix}`}</span>;
}
