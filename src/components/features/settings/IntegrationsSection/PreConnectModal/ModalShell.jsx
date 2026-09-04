"use client";

import { ModalPortal } from "@/components/ui";

/**
 * ⚠️ `lg` IS max-w-4xl, NOT 3xl, AND THE EXTRA WIDTH BUYS FEWER WRAPPED LINES.
 * The two-column walkthrough was wrapping almost every instruction onto a second
 * row at 3xl, which is what made five steps read as a wall. A wider left column
 * is a shorter left column.
 */
const WIDTHS = {
  md: "max-w-lg",
  lg: "max-w-4xl",
};

/**
 * The frame every integration modal sits in.
 *
 * ⚠️ IT IS CAPPED AT 85vh AND THE HEADER DOES NOT SCROLL. Before the cap, a tall
 * modal simply grew past the viewport: the title went off the top, the primary
 * button went off the bottom, and on a 13" laptop the Shopify walkthrough had no
 * reachable Connect button at all. The card is now a flex column — fixed header,
 * flexible body — so the close control is always on screen.
 *
 * ⚠️ `min-h-0` ON THE BODY IS WHAT MAKES THE CAP WORK AT ALL. A flex
 * child defaults to min-height:auto, which refuses to shrink below its content,
 * so the body would push the card past 80vh and nothing would scroll. Deleting it
 * silently restores the original bug.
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
          ⚠️ `bg-raised`, NOT `bg-paper`. The surface ramp is sunken > base >
          elevated > floating, and a modal is floating — the token comment in
          globals.css says so outright ("floating — popovers, dropdowns, modals").
          This shell had been on `paper`, the BASE tone, which meant the card was
          the same colour as the page behind it in light mode and barely lifted
          off it in dark.
          It is also a readability fix, which is why it changed: light `slate`
          measures 5.42 against paper and 5.94 against raised, and light mode was
          the theme people were struggling to read.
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
            ⚠️ `flex flex-col` SO THE CHILD CAN SIZE ITSELF WITHOUT `h-full`. A
            child using height:100% here silently falls back to `auto` — the
            body's height comes from flex layout, which is not a definite height
            a percentage can resolve against, and the failure is invisible
            because `auto` looks fine until the content is taller than the box.
            Measured: card 298px, body 230px, and the child grid 382px, spilling
            84px that no scrollbar could reach. A flex child asking for
            `flex-1 min-h-0` gets a real height instead of a guess.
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
