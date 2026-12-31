import { useEffect } from 'react';

type OrientationKey = 'portrait' | 'landscape';

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase();
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'color', 'range'].includes(type);
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  return false;
}

/**
 * Menyelaraskan tinggi viewport aktual (--vvh) dengan window.visualViewport
 * secara aman saat rotasi landscape <-> portrait serta mencegah zoom/loncatan
 * layar HP & tablet ketika keyboard virtual muncul atau ditutup.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    const baselines: Record<OrientationKey, number> = {
      portrait: 0,
      landscape: 0,
    };
    let lastOrientation: OrientationKey =
      window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    const timers: number[] = [];

    const clearTimers = () => {
      while (timers.length > 0) {
        const id = timers.pop();
        if (id !== undefined) window.clearTimeout(id);
      }
    };

    const getOrientation = (): OrientationKey => {
      // Pakai perbandingan width vs height saat ini; lebih akurat daripada window.screen saat rotasi
      return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    };

    const resetScrollIfNeeded = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const update = (fromOrientationChange = false) => {
      const vv = window.visualViewport;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      const vvH = vv ? vv.height : winH;
      const orientation = getOrientation();
      const orientationChanged = fromOrientationChange || orientation !== lastOrientation;
      const focusedEditable = isEditableElement(document.activeElement);

      if (orientationChanged) {
        lastOrientation = orientation;
        // Saat rotasi, jangan pakai baseline lama yang mungkin masih ukuran orientasi sebelumnya
        baselines[orientation] = Math.max(winH, vvH);
        delete root.dataset.keyboardOpen;
        resetScrollIfNeeded();
      }

      // Gunakan ukuran viewport terkecil saat keyboard aktif, tetapi saat rotasi tanpa fokus input
      // gunakan winH agar tinggi tidak terjebak di tinggi landscape sebelumnya.
      const effectiveH =
        !focusedEditable && orientationChanged ? Math.max(winH, vvH) : vvH;

      const currentBaseline = baselines[orientation] || 0;
      if (!focusedEditable) {
        // Saat keyboard tertutup, perbarui baseline ke tinggi penuh terbaru untuk orientasi ini
        baselines[orientation] = Math.max(winH, vvH);
      } else if (Math.max(winH, vvH) > currentBaseline) {
        baselines[orientation] = Math.max(winH, vvH);
      }

      const safeH = Math.max(240, Math.round(effectiveH));
      root.style.setProperty('--vvh', `${safeH}px`);
      root.dataset.orientation = orientation;

      const isTouchOrCompact =
        winW < 1024 ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

      const baseline = baselines[orientation] || Math.max(winH, vvH);
      const shrink = baseline - vvH;
      const keyboardLikelyOpen = isTouchOrCompact && focusedEditable && shrink > 140;

      if (keyboardLikelyOpen) {
        root.dataset.keyboardOpen = 'true';
      } else {
        delete root.dataset.keyboardOpen;
      }

      if (isTouchOrCompact) {
        resetScrollIfNeeded();
      }
    };

    const scheduleRotationRecovery = () => {
      clearTimers();
      delete root.dataset.keyboardOpen;
      const nextOrientation = getOrientation();
      baselines[nextOrientation] = 0;

      // Mobile Safari / Android WebView memperbarui visualViewport secara bertahap setelah rotasi
      requestAnimationFrame(() => update(true));
      for (const delay of [80, 220, 450, 800]) {
        timers.push(
          window.setTimeout(() => {
            const o = getOrientation();
            if (!isEditableElement(document.activeElement)) {
              baselines[o] = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
            }
            update(false);
          }, delay)
        );
      }
    };

    const handleResize = () => update(false);
    const handleFocusIn = () => {
      update(false);
      timers.push(window.setTimeout(() => update(false), 180));
    };
    const handleFocusOut = () => {
      // Beri jeda agar keyboard selesai menutup lalu pulihkan tinggi penuh
      timers.push(
        window.setTimeout(() => {
          if (!isEditableElement(document.activeElement)) {
            delete root.dataset.keyboardOpen;
            resetScrollIfNeeded();
          }
          update(false);
        }, 220)
      );
    };

    update(true);

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', handleResize);
      vv.addEventListener('scroll', handleResize);
    }
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', scheduleRotationRecovery);
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('pageshow', scheduleRotationRecovery);

    return () => {
      clearTimers();
      if (vv) {
        vv.removeEventListener('resize', handleResize);
        vv.removeEventListener('scroll', handleResize);
      }
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', scheduleRotationRecovery);
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('pageshow', scheduleRotationRecovery);
      delete root.dataset.keyboardOpen;
    };
  }, []);
}
