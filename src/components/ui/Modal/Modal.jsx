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

  // ⚠️ THE PORTAL WAITS FOR MOUNT, AND THIS IS NOT DEFENSIVE PADDING.
  // The return used to be `typeof document !== "undefined" ? createPortal(...) : null`
  // — the exact server/client branch React's hydration error names as its first
  // cause. The server has no `document`, so it rendered NOTHING here; the client
  // rendered a portal on its very first pass. Any page with a modal already open
  // at SSR (`/?next=…` opens the login modal) hydrated a tree the server never
  // sent and React tore the subtree down and rebuilt it.
  //
  // Gating on state instead means the first CLIENT render also returns null,
  // matching the server exactly, and the portal appears in the commit after
  // hydration. Same visible result, no mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!isOpen || !mounted) return null;

  // ⚠️ black, NOT coal. A scrim has one job: make the ground DARKER than the
  // floating surface so the surface reads as floating. coal (#2a2a2e) is one of
  // the palette's two FIXED anchors — it does not flip with the theme — so on a
  // dark page (sand #0b0a0e) `bg-coal/80` LIGHTENS the ground to #242428, which
  // is 7 levels off the modal's own raised #2b2934. The modal and the scrim
  // became the same colour and the box stopped having an edge.
  //
  // black/70 darkens whatever is behind it in both themes: #030304 on the dark
  // page, still a proper dim on the light one. Same class of bug as a coal
  // button on a raised surface; pick a scrim by what it must do to the ground,
  // not from the surface ramp.
  //
  // The 20% default below has the same flaw but is a far milder dose and rides
  // on a blur, so it is left alone rather than swept in here.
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
