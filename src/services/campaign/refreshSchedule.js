/**
 * Creative refresh schedule — cadence based on monthly ad spend tier.
 * Higher spend = more frequent creative rotation to combat fatigue.
 * Pure function, deterministic lookup.
 */

const SPEND_TIERS = [
  { maxCents: 500_00,    creativesPerMonth: 4,  label: "Monthly refresh" },
  { maxCents: 2000_00,   creativesPerMonth: 8,  label: "Bi-weekly refresh" },
  { maxCents: 5000_00,   creativesPerMonth: 12, label: "Weekly refresh" },
  { maxCents: 20000_00,  creativesPerMonth: 20, label: "Twice-weekly refresh" },
  { maxCents: Infinity,  creativesPerMonth: 30, label: "Continuous refresh" },
];

/**
 * Get recommended creative refresh cadence based on monthly spend.
 * @param {number} monthlySpendCents - Monthly ad spend in cents
 * @returns {{ creativesPerMonth: number, cadenceLabel: string, nextRefreshDate: string }}
 */
export function getRefreshCadence(monthlySpendCents) {
  if (!monthlySpendCents || monthlySpendCents <= 0) {
    return { creativesPerMonth: 0, cadenceLabel: "No spend", nextRefreshDate: null };
  }

  const tier = SPEND_TIERS.find((t) => monthlySpendCents <= t.maxCents) || SPEND_TIERS[SPEND_TIERS.length - 1];
  const daysPerCreative = Math.round(30 / tier.creativesPerMonth);
  const nextRefresh = new Date();
  nextRefresh.setDate(nextRefresh.getDate() + daysPerCreative);

  return {
    creativesPerMonth: tier.creativesPerMonth,
    cadenceLabel: tier.label,
    nextRefreshDate: nextRefresh.toISOString().slice(0, 10),
  };
}
