import { PLAIN, LIVE } from "./scenariosChat";
import { CAMPAIGN, DRAFT } from "./scenariosCampaign";
import { SWITCH } from "./scenariosSwitch";

/** Every scenario, in the order an account runs them (D1-D3 need C1's draft). */
export const SCENARIOS = [...PLAIN, ...CAMPAIGN, ...DRAFT, ...LIVE, ...SWITCH];

/** The scenarios a run asked for, keeping the ones they depend on. Pure. */
export function pick(ids) {
  if (!ids?.length) return SCENARIOS;
  const wanted = new Set(ids);
  for (const s of SCENARIOS) if (wanted.has(s.id) && s.after) wanted.add(s.after);
  return SCENARIOS.filter((s) => wanted.has(s.id));
}

/** Scenarios grouped by account, each list in run order. Accounts run side by side. Pure. */
export function byAccount(list) {
  return list.reduce((m, s) => m.set(s.account, [...(m.get(s.account) || []), s]), new Map());
}
