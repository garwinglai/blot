"use client";

import { ModalPortal } from "@/components/ui";

/**
 * `lg` is max-w-4xl so the two-column Shopify walkthrough does not wrap nearly
 * every instruction onto a second line.
 */
const WIDTHS = {
  md: "max-w-lg",
  lg: "max-w-4xl",
};

/**
 * The frame every integration modal sits in.
 *
 * Capped at 85vh as a flex column with a fixed header and flexible body, so the
 * title, close control and primary button stay on screen on short viewports.
 *
 * ⚠️ `min-h-0` on the body is what makes the cap work. A flex child defaults to
 * min-height:auto, so without it the body pushes the card past the cap and
 * nothing scrolls.
 *
 * `bodyScroll={false}` hands scrolling to the child instead. The Shopify flow
 * needs that: it scrolls its steps column on its own so the input column can stay
 * put, which is the entire point of splitting it in two.
 */
export default function ModalShell({ title, onClose, size = "md", bodyScroll = true, children }) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-coal/50 backdrop-blur-sm" onClick={onClose} />

        {/*
          `bg-raised`, not `bg-paper`. A modal is the floating tone on the surface
          ramp (see globals.css). `paper` is the page's own tone, so the card would
          not lift off it, and `slate` text reads better on raised.
        */}
        <div
          className={`relative bg-raised rounded-xl shadow-xl ${WIDTHS[size] || WIDTHS.md} w-full mx-4 max-h-[85vh] flex flex-col`}
        >
          <div className="flex items-start justify-between p-6 pb-4 flex-shrink-0">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <button onClick={onClose} className="p-1 -m-1 text-slate hover:text-ink" aria-label="Close">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/*
            ⚠️ `flex flex-col` so the child sizes itself with `flex-1 min-h-0`,
            not `h-full`. The body's height comes from flex layout, so a child's
            height:100% falls back to auto and overflows with no reachable
            scrollbar once content is taller than the box.
          */}
          <div
            className={`flex-1 min-h-0 px-6 pb-6 flex flex-col ${bodyScroll ? "overflow-y-auto" : "overflow-hidden"}`}
          >
            {children}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
