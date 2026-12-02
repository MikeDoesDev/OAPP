import {useEffect} from 'react';

/**
 * Phone top bar (spec decision 24): after scrolling down 64 px, sets data-topbar="faded" on <html>, so CSS fades the
 * bar to just the photo and the logo; any scroll up removes it. Passive listener, at most one update per frame.
 */
export function useScrollFade() {
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const root = document.documentElement;
      if (y < 64 || y < last - 4) root.removeAttribute('data-topbar');
      else if (y > last + 4) root.setAttribute('data-topbar', 'faded');
      last = y;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      document.documentElement.removeAttribute('data-topbar');
    };
  }, []);
}
