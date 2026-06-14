"use client";

import { useEffect } from "react";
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
  darkBackdrop = false,
  glow = false,
  // Backdrop click and Escape close by default. Set either false for modals
  // where accidental dismissal would lose state (e.g. a launch in progress),
  // so only the explicit X / Cancel controls close it.
  closeOnBackdrop = true,
  closeOnEscape = true,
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

  if (!isOpen) return null;

  const backdropClass = darkBackdrop
    ? "bg-coal/80"
    : "bg-coal/20 backdrop-blur-sm";

  const glowStyle = glow
    ? { boxShadow: "0 0 100px 40px rgba(210, 180, 195, 0.6)" }
    : undefined;

  const modalContent = (
    <div className={`fixed inset-0 ${darkBackdrop ? "z-[100]" : "z-50"} flex items-center justify-center p-4`}>
      {/* Backdrop */}
      <div
        className={`absolute inset-0 ${backdropClass}`}
        onClick={closeOnBackdrop ? onClose : undefined}
      />

      {/* Modal */}
      <div
        className={`relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full ${maxWidth} p-6`}
        style={glowStyle}
      >
        {/* Header with optional close button */}
        {(title || showCloseButton) && (
          <div className={`${showCloseButton ? "flex items-center justify-between" : ""} mb-4`}>
            {title && (
              <h3 className={`text-lg font-medium text-ink ${!showCloseButton ? "text-center" : ""}`}>
                {title}
              </h3>
            )}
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

        {/* Divider only for centered titles */}
        {title && !showCloseButton && (
          <div className="border-t border-silver/30 mb-5" />
        )}

        {children}
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : null;
}
