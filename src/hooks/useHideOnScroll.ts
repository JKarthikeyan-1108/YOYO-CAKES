import { useEffect, useState } from 'react';

// true while the user scrolls down, false as soon as they scroll up or return near the top.
export function useHideOnScroll(threshold = 8) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y <= 96) {
        setHidden(false);
        last = y;
        return;
      }
      if (Math.abs(y - last) < threshold) return;
      setHidden(y > last);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  return hidden;
}
