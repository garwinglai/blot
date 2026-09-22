/**
 * Client-side credit pre-flight — call BEFORE an action that fires an LLM or a
 * Fal generation, so the user sees "add credits" instantly, we don't waste the
 * call, and any staged work the action carries (an edit ledger, a regen) is kept
 * instead of cleared into a 402.
 *
 * Returns the decision `{ ok, spendable, plan, heldBack, purchasedDollars }`, or
 * `null` on any transport error — in which case the caller MUST fail OPEN and let
 * the action proceed. The server-side gate on every endpoint is the real
 * protection; this is only for instant UX, so a transient status blip must never
 * wrongly tell a paying user they're out of credits.
 */
export async function preflightCredits() {
  try {
    const res = await fetch("/api/credits/preflight");
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Run the pre-flight gate and, when the user can't afford the action, raise a
 * global `blot:out-of-credits` event (the PersistentChatPanel listens for it and
 * opens the out-of-credits modal). Returns true if the action may proceed —
 * including on a transport error, so callers fail OPEN and the server gate stays
 * the backstop. Use this from any component that can't reach the chat hook's
 * `ensureCredits` (regen banners, report cards) before clearing staged work.
 */
export async function gateCreditsOrSignal() {
  const pre = await preflightCredits();
  if (pre && pre.ok === false) {
    if (typeof window !== "undefined") {
      // ⚠️ TWO DIFFERENT EVENTS, AND TELLING THEM APART IS NOT COSMETIC. An
      // expired trial usually still has credits, so "you're out of credits" would
      // be a false statement the user can disprove by looking at their balance.
      // The trial verdict is checked FIRST for the same reason the server checks
      // it first — when both are true, the deadline is the real reason.
      const { event, detail } = pre.trialOver
        ? {
            event: "blot:trial-over",
            detail: { plan: pre.plan || "free", endsAt: pre.trialEndsAt || null },
          }
        : {
            event: "blot:out-of-credits",
            detail: {
              plan: pre.plan || "free",
              heldBack: pre.heldBack || false,
              purchasedDollars: pre.purchasedDollars || 0,
            },
          };
      window.dispatchEvent(new CustomEvent(event, { detail }));
    }
    return false;
  }
  return true;
}
