"use client";

import { useMemo, useCallback, useEffect, useState } from "react";
import { ArrowDownIcon } from "@heroicons/react/24/outline";

/**
 * Sticky pill above the chat composer pointing to the latest unsubmitted
 * intake card. Solves the "card scrolls out of view as user chats" problem:
 * once a long conversation grows, finding the active card requires scrolling
 * — this gives users a one-click way to jump back to it.
 *
 * Active card definition: the latest assistant message in `messages` that
 * carries `metadata.intake_card_request`. If a NEWER assistant message also
 * has an intake_card_request, that newer one wins (older is superseded —
 * see ChatHistory's getLatestIntakeCardId).
 *
 * Visibility logic via IntersectionObserver:
 *   - Card visible in viewport (≥ 25% of its height) → HIDE pill (no value)
 *   - Card scrolled past or above viewport → SHOW pill
 *   - Card not yet rendered or no active card → HIDE pill
 *
 * Click → smooth-scrolls to the card's DOM node + applies a 1.5s pulse via
 * a `data-pulse` attribute the card listens for.
 *
 * @param {{ messages: Array, scrollContainerRef: { current: HTMLElement|null } }} props
 */
const CARD_TYPE_LABELS = {
  product_pick: "Pick a product",
  product_pricing: "Product economics",
  budget_schedule: "Budget & schedule",
  budget: "Budget & schedule",
  schedule: "Budget & schedule",
  meta_pixel: "Pick a Meta pixel",
  geo: "Geo targeting",
  customer_list: "Customer audience",
  sub_niche: "Industry sub-niche",
};

export default function ActiveCardPill({ messages, scrollContainerRef }) {
  const active = useMemo(() => {
    if (!Array.isArray(messages) || messages.length === 0) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role === "assistant" && m?.metadata?.intake_card_request) {
        return {
          messageId: m.id,
          cardType: m.metadata.intake_card_request.card_type,
        };
      }
    }
    return null;
  }, [messages]);

  // Track whether the active card is visible in the scroll viewport. Pill
  // hides when card is on screen — no point pointing to something already
  // in view. The DOM node may not exist for a tick after the message
  // renders, so we retry-find via a short interval until we get the node
  // OR the active changes.
  const [cardInView, setCardInView] = useState(false);
  useEffect(() => {
    if (!active) { setCardInView(false); return; }
    let observer = null;
    let attempts = 0;
    const tryAttach = () => {
      const target = document.getElementById(`message-${active.messageId}`);
      if (!target) {
        attempts += 1;
        if (attempts < 20) {  // ~1s of retries at 50ms — handles render delay
          return setTimeout(tryAttach, 50);
        }
        return;
      }
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            // 25% threshold: any partial scroll-past should resurface the
            // pill. The pill is small enough that re-appearing isn't jarring.
            setCardInView(entry.isIntersecting && entry.intersectionRatio >= 0.25);
          }
        },
        {
          root: scrollContainerRef?.current || null,
          threshold: [0, 0.25, 0.5],
        }
      );
      observer.observe(target);
    };
    const timer = tryAttach();
    return () => {
      if (typeof timer === "number") clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, [active, scrollContainerRef]);

  const handleClick = useCallback(() => {
    if (!active) return;
    const target = document.getElementById(`message-${active.messageId}`);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    // Pulse the card by toggling data-pulse for 1.5s. Cards (or their
    // wrappers) can read this attribute via CSS to flash a highlight ring.
    target.setAttribute("data-pulse", "true");
    setTimeout(() => target.removeAttribute("data-pulse"), 1500);
  }, [active]);

  if (!active || cardInView) return null;

  const label = CARD_TYPE_LABELS[active.cardType] || "Action needed";

  return (
    <div className="flex justify-center pointer-events-none">
      <button
        type="button"
        onClick={handleClick}
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 mb-2 text-[12px] font-medium text-paper bg-plum hover:bg-plum/90 rounded-full shadow-md transition-colors"
        aria-label={`Continue: ${label}`}
      >
        <ArrowDownIcon className="w-3.5 h-3.5 rotate-180" />
        <span>Continue: {label}</span>
      </button>
    </div>
  );
}
