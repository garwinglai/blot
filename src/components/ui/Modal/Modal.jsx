"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * Reusable modal component with backdrop and centered content.
 * Renders via portal to document.body so it centers in the full viewport.
 * @param {boolean} isOpen - Whether the modal is visible
 * @param {function} onClose - Called when backdrop is clicked or Escape pressed
 * @param {string} title - Optional modal title (centered by default)
 * @param {string} maxWidth - Tailwind max-width class (default: "max-w-md")
 * @param {boolean} showCloseButton - Show X button in header (default: false)
 * @param {ReactNode} titleAccessory - Optional node on the title row, pushed right
 *   and sitting just left of the X. For a status pill or badge that belongs to
 *   the title rather than the body.
 * @param {boolean} darkBackdrop - Use darker backdrop (default: false)
 * @param {boolean} glow - Add glow effect to modal (default: false)
 * @param {ReactNode} children - Modal content
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  maxWidth = "max-w-md",
  showCloseButton = false,
  titleAccessory = null,
  darkBackdrop = false,
  glow = false,
  // Backdrop click and Escape close by default. Set either false for modals
  // where accidental dismissal would lose state (e.g. a launch in progress),
  // so only the explicit X / Cancel controls close it.
  closeOnBackdrop = true,
  closeOnEscape = true,
  // Tall modals: `heightClass` (e.g. "h-[90vh]") fixes the height; the body
  // scrolls and `footer` stays pinned at the bottom (always reachable). When
  // either is set the box switches from padded-block to a flex column.
  heightClass = null,
  footer = null,
  children,
}) {
  // Close on Escape key
  useEffect(() => {
    if (!isOpen || !closeOnEscape) return;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, closeOnEscape]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // ⚠️ The portal waits for `mounted` state, not a `typeof document` check.
  // Branching directly on `typeof document` renders nothing on the server but a
  // portal on the client's very first pass, which is a server/client mismatch
  // React's hydration error flags. Gating on state means the first client render
  // also returns null, matching the server, and the portal appears in the
  // commit after hydration. Matters whenever a modal can already be open at SSR
  // (e.g. `/?next=…` opening the login modal).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!isOpen || !mounted) return null;

  // ⚠️ black, not coal. A scrim's job is to make the ground darker than the
  // floating surface. coal (#2a2a2e) is a fixed anchor that does not flip with
  // the theme, so on a dark page `bg-coal/80` lightens the ground instead of
  // darkening it, and the modal loses its edge against the scrim. black/70
  // darkens the ground in both themes. Pick a scrim by what it must do to the
  // ground, not from the surface ramp.
  const backdropClass = darkBackdrop
    ? "bg-black/70"
    : "bg-coal/20 backdrop-blur-sm";

  const glowStyle = glow
    ? { boxShadow: "0 0 100px 40px rgba(210, 180, 195, 0.6)" }
    : undefined;

  const isTall = !!heightClass || !!footer;

  const modalContent = (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4`}>
      {/* Backdrop */}
      <div
        className={`absolute inset-0 ${backdropClass}`}
        onClick={closeOnBackdrop ? onClose : undefined}
      />

      {/* Modal */}
      {isTall ? (
        // Tall layout: fixed height, pinned header + footer, scrollable body.
        <div
          className={`relative bg-raised rounded-2xl shadow-xl border border-silver/50 w-full ${maxWidth} ${heightClass || "max-h-[90vh]"} flex flex-col overflow-hidden`}
          style={glowStyle}
        >
          {(title || showCloseButton || titleAccessory) && (
            <div className="shrink-0 flex items-center justify-between gap-3 px-6 pt-6 pb-4">
              {title && <h3 className="text-lg font-medium text-ink">{title}</h3>}
              <div className="flex items-center gap-3">
                {titleAccessory}
                {showCloseButton && (
                  <button onClick={onClose} className="p-1 hover:bg-coal/10 rounded transition-colors" aria-label="Close modal">
                    <XMarkIcon className="w-5 h-5 text-slate" />
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">{children}</div>
          {footer && (
            <div className="shrink-0 px-6 py-4 border-t border-silver/30">{footer}</div>
          )}
        </div>
      ) : (
        <div
          className={`relative bg-raised rounded-2xl shadow-xl border border-silver/50 w-full ${maxWidth} p-6`}
          style={glowStyle}
        >
          {/* Header with optional close button */}
          {(title || showCloseButton || titleAccessory) && (
            <div
              className={`${
                showCloseButton || titleAccessory ? "flex items-center justify-between gap-3" : ""
              } mb-4`}
            >
              {title && (
                <h3
                  className={`text-lg font-medium text-ink ${
                    !showCloseButton && !titleAccessory ? "text-center" : ""
                  }`}
                >
                  {title}
                </h3>
              )}
              {(titleAccessory || showCloseButton) && (
                <div className="flex items-center gap-3">
                  {titleAccessory}
                  {showCloseButton && (
                    <button
                      onClick={onClose}
                      className="p-1 hover:bg-coal/10 rounded transition-colors"
                      aria-label="Close modal"
                    >
                      <XMarkIcon className="w-5 h-5 text-slate" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Divider only for centered titles */}
          {title && !showCloseButton && (
            <div className="border-t border-silver/30 mb-5" />
          )}

          {children}
        </div>
      )}
    </div>
  );

  // `mounted` already guarantees a browser here, so no typeof check.
  return createPortal(modalContent, document.body);
}
