/**
 * Feature flag for the Ad Sets flow (BLOT-AD-SETS-PAGE-PLAN.md).
 *
 * Gates the 4th plan surface (Brief → Ad sets → Creatives → Review), per-ad-set
 * destinations, eager generation, and the single-Review-button footer. Default
 * OFF so the live 3-step wizard is untouched while the flow is built and tested;
 * flip NEXT_PUBLIC_AD_SETS_FLOW=true to turn it on. NEXT_PUBLIC_ so client
 * components can read it (the footer + tabs are client-side).
 */
export function adSetsFlowEnabled() {
  return process.env.NEXT_PUBLIC_AD_SETS_FLOW === "true";
}
