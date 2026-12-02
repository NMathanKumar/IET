/**
 * Shared viewport and layout scroll-lock manager.
 *
 * Reference-counted so that multiple (nested/stacked) modals lock scrolling
 * once and unlock only when the LAST modal releases. Locks `body`, `html`
 * (`documentElement`), and any layout scroll containers marked with
 * `[data-modal-scroll-lock]` so background pages stay fixed to the screen.
 */

let lockCount = 0;
let previousBodyOverflow = '';
let previousBodyPaddingRight = '';
let previousHtmlOverflow = '';
let lockedContainers: Array<{ el: HTMLElement; overflow: string }> = [];

export function lockBodyScroll(): void {
  if (lockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    previousBodyPaddingRight = document.body.style.paddingRight;
    previousHtmlOverflow = document.documentElement.style.overflow;

    const clientWidth = document.documentElement.clientWidth;
    const scrollbarWidth =
      typeof window !== 'undefined' && clientWidth > 0
        ? Math.max(0, window.innerWidth - clientWidth)
        : 0;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (scrollbarWidth > 0 && scrollbarWidth < 64 && !previousBodyPaddingRight) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    lockedContainers = Array.from(
      document.querySelectorAll<HTMLElement>('[data-modal-scroll-lock]')
    ).map((el) => {
      const prev = el.style.overflow;
      el.style.overflow = 'hidden';
      return { el, overflow: prev };
    });
  }
  lockCount += 1;
}

export function unlockBodyScroll(): void {
  if (lockCount === 0) return;
  lockCount -= 1;
  if (lockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
    document.body.style.paddingRight = previousBodyPaddingRight;
    document.documentElement.style.overflow = previousHtmlOverflow;

    for (const { el, overflow } of lockedContainers) {
      el.style.overflow = overflow;
    }
    lockedContainers = [];
  }
}

// Test-only helper to observe current lock depth.
export function _getLockCount(): number {
  return lockCount;
}
