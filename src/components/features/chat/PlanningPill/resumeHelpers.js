/**
 * Scroll-to-active-intake-card helpers used by PlanningPill.Resume.
 *
 * Replaces the standalone ActiveCardPill component: the pill IS the resume
 * affordance now, so when the user clicks Resume we scroll back to the
 * latest unsubmitted intake card in chat (matching ActiveCardPill's old
 * behavior) instead of surfacing a fresh card via the API. Only when no
 * unsubmitted card exists in chat history do we fall through to the
 * /api/blot/plan/resume endpoint.
 *
 * isCardSubmitted is duplicated from ActiveCardPill's local helper and
 * stays in sync with the predicates in stateHelpers/fields.js.
 */

export function isCardSubmitted(cardType, workingDraftInputs) {
  // Null inputs → conversation has crossed past intake (or plan was emitted
  // and runStrategist wiped working_draft). In either case, all historical
  // cards are conceptually complete; don't resurface them.
  if (!workingDraftInputs) return true;
  const ui = workingDraftInputs;
  switch (cardType) {
    case "product_pick":
      return !!ui.product_id_choice;
    case "product_pricing":
      return Number.isFinite(ui.margin_override_pct);
    case "budget_schedule":
    case "budget":
    case "schedule":
      return !!ui.budget_intent?.confirmed_at;
    case "meta_pixel":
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

/**
 * Walk chat history (latest → oldest) looking for the most recent assistant
 * message carrying a plan brief (plan_id + plan_data on metadata — same
 * predicate ChatMessage.jsx uses to render the plan document affordance).
 *
 * Used by PlanningPill.Resume when intake is complete: there's no unsubmitted
 * card to scroll to, so the right "where I was" anchor is the plan brief
 * itself. Returns { messageId } or null.
 */
export function findLatestPlanBriefMessage(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    if (m?.metadata?.plan_id && m?.metadata?.plan_data) {
      return { messageId: m.id };
    }
  }
  return null;
}

/**
 * Walk chat history (latest → oldest) looking for an assistant message with
 * an intake_card_request. Return the first one whose card_type isn't yet
 * submitted. Returns null when none found.
 */
export function findLatestUnsubmittedCard(messages, workingDraftInputs) {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    const req = m?.metadata?.intake_card_request;
    if (!req) continue;
    const cardType = req.card_type;
    // Latest-card-wins semantics: if the most recent card was already
    // submitted, no older card can be "active" — they're all superseded.
    // Bail with null instead of walking further back.
    if (isCardSubmitted(cardType, workingDraftInputs)) return null;
    return { messageId: m.id, cardType };
  }
  return null;
}

/**
 * Scroll the message DOM node into view + pulse it for 1.5s via the
 * data-pulse attribute (cards can subscribe via CSS).
 *
 * Returns true when the node was found and scrolled, false otherwise.
 * Caller uses the bool to decide whether to fall through to the API.
 */
export function scrollToIntakeCard(messageId) {
  if (typeof document === "undefined" || !messageId) return false;
  const target = document.getElementById(`message-${messageId}`);
  if (!target) return false;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.setAttribute("data-pulse", "true");
  setTimeout(() => target.removeAttribute("data-pulse"), 1500);
  return true;
}
