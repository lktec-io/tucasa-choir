import { useEffect, useState } from 'react';

// True while the element is in (or near) the viewport. Used to pause
// decorative CSS animations that scroll out of view.
export function useOnScreen(ref, rootMargin = '120px') {
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);

  return visible;
}
