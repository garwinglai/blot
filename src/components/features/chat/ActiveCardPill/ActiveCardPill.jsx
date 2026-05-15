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

/**
 * Maps a card_type to a predicate that returns true when the corresponding
 * working_draft.user_inputs field has been submitted. Used to suppress the
 * pill once the user has actually filled the card via /api/strategist/intake-submit.
 *
 * Without this check the pill kept pointing at the LAST assistant message
 * carrying intake_card_request even AFTER the user submitted the card —
 * because the strategist's follow-up turn often emits chat-only text
 * (e.g. the warnings_review acknowledgement step), so the "latest
 * assistant message with a card" pointer still resolved to the submitted
 * card. The user would see "Continue: Budget & schedule" forever.
 *
 * Field references must match what intake-submit/route.js writes:
 *   - budget_intent.confirmed_at — set on every successful budget/schedule submit
 *   - product_id_choice           — set by product_pick
 *   - aov_last_computed_at (proxy via aov_override OR margin_override) — product_pricing
 *   - pixel_id_choice              — set OR explicitly null (skipped)
 *   - geo_intent                   — set when user picks geo
 *   - customer_list_choice         — string id OR "cold_prospecting" sentinel
 *   - sub_niche_choice             — set by sub_niche handler
 *   - catalog_skipped / catalog_connect_initiated_at — catalog handler
 */
function isCardSubmitted(cardType, workingDraftInputs) {
  // Null working_draft means the conversation has crossed past intake — either
  // brand-new (no intake_card_request messages in history yet, so the loop
  // wouldn't even reach here) OR the plan has been emitted and runStrategist
  // wiped working_draft. In the post-emit case, all historical intake cards
  // are by definition complete; the pill must not point back at them.
  if (!workingDraftInputs) return true;
  const ui = workingDraftInputs;
  switch (cardType) {
    case "product_pick":
      return !!ui.product_id_choice;
    case "product_pricing":
      // Submitted when user filled the per-plan economics overrides.
      // aov_override may legitimately be null (user left AOV blank), so
      // margin_override alone is the reliable signal.
      return Number.isFinite(ui.margin_override_pct);
    case "budget_schedule":
    case "budget":
    case "schedule":
      return !!ui.budget_intent?.confirmed_at;
    case "meta_pixel":
      // pixel_id_choice can be null when user skipped (Blot auto-picks).
      // Either value means the card was submitted — only `undefined` (the
      // initial state) leaves the gap open.
      return "pixel_id_choice" in ui;
    case "geo":
      return !!ui.geo_intent;
    case "customer_list":
      return !!ui.customer_list_choice;
    case "sub_niche":
      return !!ui.sub_niche_choice;
    case "catalog":
      return ui.catalog_skipped === true || !!ui.catalog_connect_initiated_at;
    default:
      return false;
  }
}

export default function ActiveCardPill({ messages, scrollContainerRef, workingDraftInputs }) {
  const active = useMemo(() => {
    if (!Array.isArray(messages) || messages.length === 0) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role === "assistant" && m?.metadata?.intake_card_request) {
        const cardType = m.metadata.intake_card_request.card_type;
        // If THIS card's submission field is already set, the card is done
        // — don't pop the pill back up. Older cards in the conversation
        // can't become active either (they're superseded), so a submitted
        // latest card means "no active card." Bail.
        if (isCardSubmitted(cardType, workingDraftInputs)) return null;
        return { messageId: m.id, cardType };
      }
    }
    return null;
  }, [messages, workingDraftInputs]);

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
