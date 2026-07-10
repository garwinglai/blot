/**
 * Format a curated priors object (buildPriorKnowledge) into the plain-language
 * fact-sheet block the LLM reads. Same facts, path-specific FRAMING — and always
 * "reference, not rules," because each campaign is a new test and the priors
 * carry uncertainty by construction.
 *
 * Kept human and tight (no jargon, dollar context, no chi-square) — this is a
 * curated block, never a raw dump. The UI renders the same object; this is only
 * the model's copy.
 */

const dollars = (cents) => (cents == null ? null : `$${(cents / 100).toFixed(2)}`);

// "won clearly" reads better than "high confidence" for a media buyer.
const CONF_LABEL = { high: "won clearly", moderate: "won", low: "edged ahead", directional: "hint only" };

function economicsLine(e) {
  if (!e) return null;
  const parts = [];
  if (e.cpa_cents) parts.push(`cost per result ${dollars(e.cpa_cents.low)}–${dollars(e.cpa_cents.high)} (typical ${dollars(e.cpa_cents.mid)})`);
  if (e.roas) parts.push(`return on ad spend ${e.roas.low.toFixed(1)}x–${e.roas.high.toFixed(1)}x`);
  return parts.length ? `Its own past range: ${parts.join(", ")}.` : null;
}

function creativeLines(c) {
  if (!c) return [];
  const out = [];
  if (c.proven?.length) {
    out.push("Angles that have worked: " + c.proven.map((p) => `${p.angle} (${CONF_LABEL[p.confidence] || p.confidence}${p.won_campaigns > 1 ? ` across ${p.won_campaigns} campaigns` : ""})`).join(", ") + ".");
  }
  if (c.meta_favored?.length) {
    out.push("Meta has repeatedly favored these, which is its pick rather than a clean test: " + c.meta_favored.map((m) => m.angle).join(", ") + ".");
  }
  if (c.weak?.length) {
    out.push("Underperformed a fair test before: " + c.weak.map((w) => w.angle).join(", ") + ".");
  }
  return out;
}

// Still-running campaigns whose read is already significant — the developing
// picture, flagged as in-progress so the model weighs it below a settled result.
function inFlightLines(inFlight) {
  if (!inFlight?.length) return [];
  const bits = inFlight.map((r) => {
    const cost = r.cpa_cents != null ? `cost per result so far ${dollars(r.cpa_cents)}` : r.roas != null ? `return on ad spend so far ${r.roas.toFixed(1)}x` : "still building results";
    const angles = r.emerging_winning_angles?.length ? `; emerging winner: ${r.emerging_winning_angles.join(", ")}` : "";
    return `one running now (${cost}${angles})`;
  });
  return [`Still in flight (not final, weigh below settled results): ${bits.join("; ")}.`];
}

/**
 * @param {object|null} priors - buildPriorKnowledge output
 * @param {{ mode: 'planning'|'analysis', productName?: string }} opts
 * @returns {string} the fact-sheet block, or "" when there's nothing to show
 */
export function formatPriorKnowledge(priors, { mode, productName = "this product" } = {}) {
  if (!priors || (!priors.campaign_count && !priors.in_flight?.length)) return "";

  const lines = [];
  if (priors.campaign_count) {
    const scope = priors.objective_matched ? "same-objective campaigns" : "past campaigns on different objectives (weigh loosely)";
    lines.push(`Reference from ${priors.campaign_count} ${scope} for ${productName}. This is knowledge, not instructions. Each campaign is a new test.`);

    const econ = economicsLine(priors.economics);
    if (econ) lines.push(econ);
    lines.push(...creativeLines(priors.creative));

    const cfg = priors.config;
    if (cfg?.typical_daily_budget_cents || cfg?.typical_duration_days) {
      const bits = [];
      if (cfg.typical_daily_budget_cents) bits.push(`${dollars(cfg.typical_daily_budget_cents)}/day`);
      if (cfg.typical_duration_days) bits.push(`${cfg.typical_duration_days}-day flights`);
      lines.push(`Has typically run: ${bits.join(", ")}.`);
    }
  } else {
    // Only in-flight learnings exist yet — no settled history to anchor on.
    lines.push(`No finished campaigns for ${productName} yet, but there's a live read below. This is knowledge, not instructions.`);
  }

  lines.push(...inFlightLines(priors.in_flight));

  // Path-specific closing instruction — the reference-not-rule contract.
  lines.push(
    mode === "analysis"
      ? "Use this to judge THIS campaign against its own history and flag deviations. The live data is the truth: if the current numbers contradict a prior, the live data wins for this verdict, and note the contradiction as a new learning."
      : "Use this as starting hypotheses. Lead with what's proven, re-test what's uncertain or Meta-favored, and keep introducing fresh angles. Weigh each prior by its confidence and back your own judgment.",
  );

  return lines.join("\n");
}
