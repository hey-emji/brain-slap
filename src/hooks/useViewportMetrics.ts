import { useEffect, useState } from 'react';

export interface ViewportMetrics {
  height: number;
  width: number;
  isKeyboardOpen: boolean;
  isCompact: boolean;
}

/**
 * Tracks the exact visible viewport height above the Android/iOS soft keyboard
 * using window.visualViewport, preventing WebView panning from pushing the
 * trivia question or HP bars off-screen.
 */
export function useViewportMetrics(): ViewportMetrics {
  const read = (): ViewportMetrics => {
    const vv = window.visualViewport;
    const width = Math.round(vv?.width ?? window.innerWidth);
    const height = Math.round(vv?.height ?? window.innerHeight);
    const layoutHeight = window.innerHeight;
    // Detect soft keyboard either via visualViewport shrinkage or short available height
    const isKeyboardOpen =
      (layoutHeight - height > 120) ||
      (document.activeElement instanceof HTMLInputElement && height < 560);
    const isCompact = height < 560;
    return { height, width, isKeyboardOpen, isCompact };
  };

  const [metrics, setMetrics] = useState<ViewportMetrics>(read);

  useEffect(() => {
    const update = () => {
      // Prevent Android WebView from scrolling the document off-screen when input focuses
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      setMetrics(read());
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('focusin', update);
    window.addEventListener('focusout', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('focusin', update);
      window.removeEventListener('focusout', update);
    };
  }, []);

  return metrics;
}
