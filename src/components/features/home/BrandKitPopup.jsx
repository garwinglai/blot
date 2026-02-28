"use client";

import { useEffect, useLayoutEffect, useMemo, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import Link from "next/link";

/**
 * Compact popup showing a summary of the user's brand kit.
 * Renders via portal to body so it appears above all panels.
 */
export default function BrandKitPopup({ isOpen, onClose, brandKit, assets = [], triggerRef }) {
  const [position, setPosition] = useState({ bottom: 0, right: 0 });

  const updatePosition = useCallback(() => {
    if (!triggerRef?.current || typeof document === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    setPosition({
      bottom: window.innerHeight - rect.top + 8,
      right: window.innerWidth - rect.right,
    });
  }, [triggerRef]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, updatePosition]);
  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  // Flatten brand_colors from { primary: [{hex}], secondary: [{hex}] } into a flat array
  const colors = useMemo(() => {
    const raw = brandKit?.brand_colors;
    if (!raw) return [];
    const result = [];
    if (raw.primary?.[0]?.hex) result.push(raw.primary[0]);
    if (raw.secondary?.[0]?.hex) result.push(raw.secondary[0]);
    // Handle legacy flat array format
    if (Array.isArray(raw) && raw.length > 0 && raw[0]?.hex) return raw;
    return result;
  }, [brandKit?.brand_colors]);

  const voice = brandKit?.brand_voice || [];
  const typography = brandKit?.typography_styles || {};
  const businessName = brandKit?.business?.business_name;
  const logos = assets.filter((a) => a.is_logo || a.isLogo);

  if (!isOpen) return null;

  const hasContent =
    colors.length > 0 ||
    logos.length > 0 ||
    voice.length > 0 ||
    (typography?.values?.length > 0);

  const popup = (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-[9998]" onClick={onClose} aria-hidden="true" />

      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.95 }}
          transition={{ duration: 0.15 }}
          className="fixed w-72 bg-paper rounded-xl shadow-xl border border-silver/30 overflow-hidden z-[9999]"
          style={{ bottom: position.bottom, right: position.right }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <h3 className="text-sm font-medium text-ink">
              {businessName || "Brand Kit"}
            </h3>
            <button
              onClick={onClose}
              className="text-slate hover:text-ink transition-colors p-0.5"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>

          {!hasContent ? (
            <div className="px-4 pb-4">
              <p className="text-xs text-slate mb-3">
                No brand kit set up yet.
              </p>
              <Link
                href="/settings?tab=brand-kit"
                onClick={onClose}
                className="text-xs text-plum hover:text-ink transition-colors"
              >
                Set up your brand kit →
              </Link>
            </div>
          ) : (
            <div className="px-4 pb-4 space-y-3">
              {/* Logos */}
              {logos.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate/60 mb-1.5">
                    Logo
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {logos.slice(0, 4).map((logo) => (
                      <div
                        key={logo.id}
                        className="w-12 h-12 rounded-lg border border-silver/40 bg-silver/20 overflow-hidden flex items-center justify-center"
                      >
                        <img
                          src={logo.url}
                          alt={logo.file_name}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                    ))}
                    {logos.length > 4 && (
                      <span className="text-[10px] text-slate self-center ml-1">
                        +{logos.length - 4}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Colors */}
              {colors.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate/60 mb-1.5">
                    Colors
                  </p>
                  <div className="flex gap-1.5 flex-wrap">
                    {colors.map((color, i) => (
                      <div
                        key={i}
                        className="w-6 h-6 rounded-md border border-silver/40"
                        style={{ backgroundColor: color.hex }}
                        title={color.customName || color.name || color.hex}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Voice */}
              {voice.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate/60 mb-1.5">
                    Voice
                  </p>
                  <div className="flex gap-1 flex-wrap">
                    {voice.map((v, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 text-[11px] text-ink bg-silver/30 rounded-full"
                      >
                        {typeof v === "string" ? v : v.trait || v.label || ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Typography */}
              {typography?.values?.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate/60 mb-1.5">
                    Typography
                  </p>
                  <p className="text-xs text-ink">
                    {typography.values.join(", ")}
                  </p>
                </div>
              )}

              {/* Edit link */}
              <Link
                href="/settings?tab=brand-kit"
                onClick={onClose}
                className="block text-[11px] text-slate hover:text-ink transition-colors pt-1"
              >
                Edit brand kit →
              </Link>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );

  return typeof document !== "undefined"
    ? createPortal(popup, document.body)
    : null;
}
