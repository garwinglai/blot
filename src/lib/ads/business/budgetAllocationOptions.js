/**
 * computeBudgetAllocationOptions — turn a budget ENVELOPE (a recurring monthly
 * budget or a one-time lump sum) into concrete, pickable allocation OPTIONS,
 * each tied to whether it clears Meta's learning phase.
 *
 * The organizing truth: ad spend only starts optimizing once the campaign
 * clears learning (~50 optimization events in a 7-day window), which needs a
 * daily budget at or above the LEARNING FLOOR (projected CPA × 50 ÷ 7). Below
 * the floor, Meta stays "learning limited" and keeps guessing — the money seeds
 * the pixel but never buys real optimization. So the right way to spend a lump
 * sum depends entirely on whether its natural daily clears that floor:
 *
 *   - monthly ÷ 30 ≥ floor  → spread evenly; clears learning week 1 and sustains.
 *   - monthly ÷ 30 < floor  → a real tradeoff:
 *       • CONCENTRATE at the floor for fewer days → actually exits learning,
 *         measures the true cost per sale, then reassess. (Money buys a read.)
 *       • SPREAD THIN all month → stays learning-limited forever. Pixel-seeding.
 *       • RAISE the budget → sustain the floor and keep optimizing.
 *
 * This is the deterministic facts + option construction. The LLM narrates the
 * tradeoff and confirms one with the user (per surface-the-LLM) — it never
 * invents the numbers. This is what a naive `monthly ÷ 30` throws away.
 *
 * @param {Object} p
 * @param {number} p.envelopeCents      The monthly or lump-sum amount, cents.
 * @param {"monthly"|"total"} p.period  How the envelope is framed.
 * @param {number} p.floorDailyCents    Learning-phase floor (projected CPA × 50 ÷ 7,
 *                                       $5-rounded — pass recommendedLearningDailyCents).
 * @param {number} [p.learningDays=7]
 * @param {number} [p.monthDays=30]
 * @returns {Object|null} allocation facts + `options[]` + `recommended_key`, or null.
 */
export function computeBudgetAllocationOptions({
  envelopeCents,
  period,
  floorDailyCents,
  learningDays = 7,
  monthDays = 30,
} = {}) {
  if (!(envelopeCents > 0) || !(floorDailyCents > 0)) return null;

  const isMonthly = period === "monthly";
  const evenDailyCents = isMonthly ? Math.round(envelopeCents / monthDays) : null;
  // Whole days the envelope funds when run AT the floor (clear-learning pace).
  const daysAtFloor = Math.floor(envelopeCents / floorDailyCents);
  const clearsAtFloor = daysAtFloor >= learningDays;
  const totalToClearOnceCents = floorDailyCents * learningDays;   // min for one clean read
  const monthlyToSustainCents = floorDailyCents * monthDays;      // to run the floor all month

  const options = [];

  if (isMonthly && evenDailyCents >= floorDailyCents) {
    // Natural monthly daily already clears the floor — spreading evenly both
    // clears learning and sustains optimization. No tradeoff to weigh.
    options.push({
      key: "spread_even",
      label: "Spread evenly across the month",
      daily_cents: evenDailyCents,
      duration_days: monthDays,
      total_cents: evenDailyCents * monthDays,
      clears_learning: true,
      note: "Sustains the learning floor every day — clears learning in the first week and keeps optimizing all month.",
      recommended: true,
    });
  } else {
    // Envelope's natural daily is below the floor (or it's a one-time total).
    const concentrateDays = Math.max(1, daysAtFloor);
    options.push({
      key: "clear_learning",
      label: "Concentrate at the learning floor",
      daily_cents: floorDailyCents,
      duration_days: concentrateDays,
      total_cents: floorDailyCents * concentrateDays,
      clears_learning: clearsAtFloor,
      note: clearsAtFloor
        ? `Runs the floor for ~${concentrateDays} days — enough to exit learning and measure the true cost per sale, then reassess.`
        : `Even at the floor this funds only ~${concentrateDays} day(s), short of the ${learningDays} Meta needs — it won't fully clear learning. Raising the budget is the honest fix.`,
      recommended: clearsAtFloor,
    });
    if (isMonthly) {
      options.push({
        key: "spread_thin",
        label: "Spread thin across the month",
        daily_cents: evenDailyCents,
        duration_days: monthDays,
        total_cents: evenDailyCents * monthDays,
        clears_learning: false,
        note: "Below the floor every day — Meta stays learning-limited and keeps guessing. Pixel-seeding, not a real test.",
        recommended: false,
      });
    }
    options.push({
      key: "raise_budget",
      label: isMonthly ? "Raise the budget to sustain the floor all month" : "Raise the budget to clear learning",
      daily_cents: floorDailyCents,
      duration_days: isMonthly ? monthDays : learningDays,
      total_cents: isMonthly ? monthlyToSustainCents : totalToClearOnceCents,
      clears_learning: true,
      note: isMonthly
        ? "Sustains the floor every day for a full month of real optimization."
        : `Funds the full ${learningDays}-day learning window for one clean read.`,
      // Recommend raising only when the budget can't even clear learning once —
      // otherwise concentrating is the productive move.
      recommended: !clearsAtFloor,
    });
  }

  const recommended = options.find((o) => o.recommended) || options[0] || null;

  return {
    period,
    envelope_cents: envelopeCents,
    floor_daily_cents: floorDailyCents,
    even_daily_cents: evenDailyCents,
    even_clears_learning: isMonthly ? evenDailyCents >= floorDailyCents : null,
    days_at_floor: daysAtFloor,
    clears_learning_at_floor: clearsAtFloor,
    total_to_clear_learning_cents: totalToClearOnceCents,
    monthly_to_sustain_floor_cents: isMonthly ? monthlyToSustainCents : null,
    options,
    recommended_key: recommended?.key || null,
  };
}
