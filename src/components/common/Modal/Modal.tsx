/**
 * Modal Component
 * Accessible dialog with focus trap, Escape-to-close, focus restore,
 * backdrop dismissal and reference-counted body scroll lock. WCAG 2.1 AA.
 *
 * Stacking: multiple modals may be open at once. Each locks the body via a
 * shared reference-counted manager, so scrolling only unlocks when the last
 * modal closes. Each modal traps focus within its own dialog and restores
 * focus to whatever was focused before it opened.
 */

import { useEffect, useRef, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { lockBodyScroll, unlockBodyScroll } from './scrollLock';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Returns focusable descendants that are actually visible/operable.
// Visibility is determined via computed style (display/visibility) and the
// `hidden`/`aria-hidden` attributes rather than layout geometry, so the logic
// works both in real browsers and in jsdom (where getBoundingClientRect is 0).
function isHidden(el: Element): boolean {
  if (el.hasAttribute('disabled')) return true;
  if (el.hasAttribute('hidden')) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const style =
    typeof window !== 'undefined' && window.getComputedStyle ? window.getComputedStyle(el) : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden')) {
    return true;
  }
  return false;
}

function getVisibleFocusable(container: Element | null): Element[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => !isHidden(el));
}

export type ModalSize = 'md' | 'lg' | 'xl' | 'wide';
export type ModalVariant = 'default' | 'editorial';

const MODAL_SIZE_CLASSES: Record<ModalSize, string> = {
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-2xl',
  wide: 'max-w-[820px]',
};

const MODAL_VARIANT_CLASSES: Record<ModalVariant, string> = {
  default: 'rounded-lg shadow-lg',
  editorial:
    'border-[1.5px] border-border-default rounded-[22px] shadow-[0_24px_60px_rgba(35,45,63,0.14)]',
};

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  closeOnBackdrop?: boolean;
  closeLabel?: string;
  size?: ModalSize;
  variant?: ModalVariant;
  ariaLabelledBy?: string;
  contentClassName?: string;
  className?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  closeOnBackdrop = true,
  closeLabel = 'Close dialog',
  size = 'md',
  variant = 'default',
  ariaLabelledBy,
  contentClassName,
  className = '',
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = getVisibleFocusable(dialogRef.current);
        if (focusable.length === 0) {
          // Nothing focusable: keep focus on the dialog itself.
          event.preventDefault();
          (dialogRef.current as HTMLElement)?.focus();
          return;
        }
        const first = focusable[0] as HTMLElement;
        const last = focusable[focusable.length - 1] as HTMLElement;
        const active = document.activeElement as HTMLElement;
        const insideDialog = dialogRef.current?.contains(active);

        // Escaped focus (active element outside this dialog): pull it back in.
        if (!insideDialog) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current = document.activeElement as HTMLElement;
    lockBodyScroll();

    // Move focus into the dialog (first visible focusable, else the dialog).
    const node = dialogRef.current as HTMLElement;
    const focusable = getVisibleFocusable(node);
    if (focusable.length > 0) {
      (focusable[0] as HTMLElement).focus?.();
    } else if (node) {
      node.focus?.();
    }

    return () => {
      unlockBodyScroll();
      if (previouslyFocused.current instanceof HTMLElement) {
        previouslyFocused.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const onBackdropMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (closeOnBackdrop && event.target === event.currentTarget) {
      onClose?.();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 h-[100dvh] w-screen bg-black/50 flex items-center justify-center p-4 sm:p-6 z-[1050] overflow-hidden overscroll-none"
      onMouseDown={onBackdropMouseDown}
      data-testid="modal-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : ariaLabelledBy}
        tabIndex={-1}
        className={`relative bg-white w-full ${MODAL_SIZE_CLASSES[size]} max-h-[calc(100dvh-32px)] sm:max-h-[calc(100dvh-48px)] flex flex-col overflow-hidden ${MODAL_VARIANT_CLASSES[variant]} ${className}`}
        onKeyDown={handleKeyDown}
      >
        {title && (
          <div className="flex items-center justify-between gap-4 p-6 border-b border-border-default">
            <h2 id={titleId} className="m-0 text-xl font-semibold text-ink">
              {title}
            </h2>
            <button
              type="button"
              className="flex-shrink-0 inline-flex items-center justify-center w-8 h-8 border-none bg-transparent rounded text-slate cursor-pointer hover:bg-surface-light focus-visible:outline-2 focus-visible:outline-brand-primary focus-visible:outline-offset-2"
              aria-label={closeLabel}
              onClick={onClose}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path
                  d="M4 4l8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        )}
        <div className={contentClassName ?? 'p-6 overflow-y-auto overscroll-contain'}>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default Modal;
