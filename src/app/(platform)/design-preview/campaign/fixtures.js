// Mock campaign-detail fixtures for design exploration.
// Numbers are realistic, not API-derived. Cents for currency.

const HEALTHY_HISTORY = [
  { actor: "blot", action: "Approved & launched campaign", detail: null, date: "Apr 18" },
  { actor: "blot", action: "Auto-paused underperforming ad", detail: "Ad #3 — CTR 0.6%, killed by guardrail", date: "Apr 20" },
  { actor: "you", action: "Asked Blot to refresh creatives", detail: "awaiting your approval", date: "Apr 22" },
  { actor: "you", action: "Edited daily budget", detail: "$50 → $75", date: "Apr 24" },
  { actor: "meta", action: "Status changed to Active", detail: "approved by Meta review", date: "Apr 18" },
];

const IMPORTED_HISTORY = [
  { actor: "meta", action: "Campaign created", detail: "outside Blot, in Ads Manager", date: "Mar 12" },
  { actor: "you", action: "Connected Meta account", detail: "campaign synced to Blot", date: "Apr 22" },
  { actor: "blot", action: "Generated retroactive plan", detail: "target estimated from industry benchmark", date: "Apr 26" },
];

const baseHealthy = {
  name: "Spring Lead Gen — California",
  status: "Active",
  source: "blot",
  hasPlan: true,
  hasProductData: true,
  objective: "Lead Generation",
  optimizationEvent: "Lead form submission",
  daysRunning: 8,
  totalDays: 14,
  dailyBudgetCents: 5000,
  lifetimeBudgetCents: 50000,
  spentCents: 34000,
  insights: {
    leads: 12,
    cplCents: 2833,
    ctrPct: 4.2,
    cpcCents: 120,
    impressions: 84000,
    clicks: 3528,
  },
  targets: { cplCents: 4000, estimated: false },
  benchmarks: {
    cplCents: { low: 2500, mid: 3500, high: 5500 },
    ctrPct: { low: 1.5, mid: 2.8, high: 4.5 },
    confidence: "high",
    source: "platform",
    sampleSize: 142,
  },
  verdict: {
    tier: "good",
    summary:
      "Performing well. $340 spent of $500, 12 leads at $28 each — $12 below your $40 target. CTR is 4.2%, above the platform average of 2.8%.",
    nextStep:
      "Wait. Let it run 3 more days to confirm before scaling. We'll re-check Friday.",
  },
  history: HEALTHY_HISTORY,
};

const importedFresh = {
  ...baseHealthy,
  name: "Apr Sales — National",
  source: "imported",
  hasPlan: false,
  hasProductData: false,
  objective: "Conversions",
  optimizationEvent: "Purchase",
  daysRunning: 21,
  totalDays: null,
  dailyBudgetCents: 7500,
  lifetimeBudgetCents: null,
  spentCents: 124300,
  insights: {
    purchases: 18,
    cpaCents: 6906,
    roas: 1.4,
    ctrPct: 1.8,
    cpcCents: 180,
    impressions: 312000,
    clicks: 5616,
    revenueCents: 174020,
  },
  targets: { cpaCents: null, estimated: false },
  verdict: null,
  history: IMPORTED_HISTORY,
};

const importedAnalyzed = {
  ...importedFresh,
  hasPlan: true,
  hasProductData: false,
  targets: { cpaCents: 4500, estimated: true },
  benchmarks: {
    cpaCents: { low: 3500, mid: 4500, high: 7000 },
    ctrPct: { low: 1.0, mid: 1.7, high: 2.6 },
    confidence: "moderate",
    source: "industry",
    sampleSize: null,
  },
  verdict: {
    tier: "watch",
    summary:
      "Likely underperforming — target estimated. CPA is $69, above the industry benchmark of $45. Connect your product to get a Blot-specific verdict.",
    nextStep:
      "Add your product margin so we can score this against your real economics. With your inputs, we may find this is fine — or worth pausing.",
  },
};

const underperforming = {
  ...baseHealthy,
  name: "Q2 Lead Push — Texas",
  spentCents: 28000,
  daysRunning: 11,
  insights: {
    leads: 2,
    cplCents: 14000,
    ctrPct: 0.9,
    cpcCents: 320,
    impressions: 28000,
    clicks: 252,
  },
  verdict: {
    tier: "critical",
    summary:
      "Underperforming. $280 spent, 2 leads at $140 each — 3.5× your $40 target. CTR 0.9% is below the platform average of 2.8%, suggesting weak creative or audience match.",
    nextStep:
      "Pause and rework. Either the creative isn't matching this audience, or the audience itself is wrong. Don't keep spending until we test a new angle.",
  },
};

const learningPhase = {
  ...baseHealthy,
  name: "New Spring Promo",
  daysRunning: 2,
  spentCents: 8400,
  insights: {
    leads: 1,
    cplCents: 8400,
    ctrPct: 2.1,
    cpcCents: 175,
    impressions: 12000,
    clicks: 252,
  },
  verdict: {
    tier: "learning",
    summary:
      "Still learning. 2 days in, Meta needs ~48 more leads before it can optimize confidently. Early signal looks normal.",
    nextStep:
      "Wait. Don't change anything for 5 more days. Editing budget or creatives now will reset the learning phase.",
  },
};

export const FIXTURES = {
  healthy: baseHealthy,
  importedFresh,
  importedAnalyzed,
  underperforming,
  learningPhase,
};

export const FIXTURE_LABELS = {
  healthy: "Healthy (Blot-generated)",
  importedFresh: "Imported, fresh (loading)",
  importedAnalyzed: "Imported, analyzed (estimated target)",
  underperforming: "Underperforming",
  learningPhase: "Learning phase",
};
