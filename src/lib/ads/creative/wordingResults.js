/**
 * Which of an ad's wordings Meta actually served, and how each one did.
 *
 * An ad now ships up to five primary texts and five headlines and Meta picks
 * between them per impression (see copyVariants.js). That hands a real decision
 * to Meta — and until this file existed, Blot could not say what Meta decided.
 * Handing over a decision you cannot report on is not delegation, it is a blind
 * spot, and reporting is the job.
 *
 * Meta answers through the Insights asset breakdowns: `body_asset` and
 * `title_asset` split an ad's rows by which wording was shown. The metric set is
 * limited (impressions, clicks, spend, actions) — enough for the only question
 * worth asking here, which is whether one line earns attention better than
 * another on the SAME picture and the SAME audience.
 *
 * ## Why this reports and does not judge
 *
 * It computes the rates and states the sample size, and stops. It does not crown
 * a winner, and it deliberately does not blend the numbers into a score — a
 * composite of normalized metrics reads as precision and carries none. The
 * analyst is the LLM; this hands it facts it can be held to.
 *
 * The one judgement it DOES make is whether a comparison is readable at all,
 * because that is arithmetic rather than strategy. A wording with 200
 * impressions and one click has a 0.5% CTR that means nothing, and a model shown
 * that number without the caveat will explain it confidently.
 *
 * Pure — no IO.
 */

/**
 * Impressions one wording needs before its click rate says anything.
 *
 * Typical Meta feed CTR sits near 1%, so 1,000 impressions is roughly 10 clicks
 * — the point where a real gap between two lines starts to clear the noise and
 * below which the difference is which wording got lucky. Deliberately a blunt
 * floor rather than a significance test: a p-value on top of Meta's own
 * non-random allocation would be false precision, and the floor is the honest
 * part of that calculation anyway.
 */
export const MIN_IMPRESSIONS_TO_READ = 1000;

const rate = (num, den) => (den > 0 ? (num / den) * 100 : 0);

/**
 * Roll per-wording rows up into one record per ad per field.
 *
 * @param {Array} rows — normalized breakdown rows:
 *   { adId, adName, field: "primary_text"|"headline", text, impressions, clicks, spendCents, conversions }
 * @returns {Array<{
 *   adId, adName, field, readable, wordings: Array<{
 *     text, impressions, clicks, ctr, spendCents, conversions, costPerConversionCents, readable
 *   }>
 * }>}
 */
export function readWordingResults(rows) {
  const groups = new Map();

  for (const r of Array.isArray(rows) ? rows : []) {
    const text = typeof r?.text === "string" ? r.text.trim() : "";
    if (!r?.adId || !r?.field || !text) continue;
    const groupKey = `${r.adId}::${r.field}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, { adId: r.adId, adName: r.adName || null, field: r.field, byText: new Map() });
    }
    const group = groups.get(groupKey);
    // Meta returns one row per wording PER DAY when a time increment is in play,
    // so the same line arrives several times and has to be summed rather than
    // overwritten — otherwise a long-running ad reports its last day as its life.
    const acc = group.byText.get(text)
      || { text, impressions: 0, clicks: 0, spendCents: 0, conversions: 0 };
    acc.impressions += Number(r.impressions) || 0;
    acc.clicks += Number(r.clicks) || 0;
    acc.spendCents += Number(r.spendCents) || 0;
    acc.conversions += Number(r.conversions) || 0;
    group.byText.set(text, acc);
  }

  const out = [];
  for (const group of groups.values()) {
    const wordings = [...group.byText.values()]
      .map((w) => ({
        ...w,
        ctr: rate(w.clicks, w.impressions),
        costPerConversionCents: w.conversions > 0 ? Math.round(w.spendCents / w.conversions) : null,
        readable: w.impressions >= MIN_IMPRESSIONS_TO_READ,
      }))
      .sort((a, b) => b.impressions - a.impressions);

    // ⚠️ READABLE MEANS EVERY WORDING CLEARS THE FLOOR, not the leader alone.
    // Comparing a line with 40,000 impressions against one with 80 is not a
    // comparison — it is Meta telling you it stopped serving the second one,
    // which is worth knowing but is not evidence about the words.
    out.push({
      ...group,
      byText: undefined,
      wordings,
      readable: wordings.length > 1 && wordings.every((w) => w.readable),
    });
  }
  return out;
}

const dollars = (cents) => `$${((cents || 0) / 100).toFixed(2)}`;

/**
 * Render the results for the analyst, as plain lines.
 *
 * Says the sample size on every line and says outright when a comparison cannot
 * be read yet, because "not enough data" is a finding the owner deserves rather
 * than silence they will read as "no difference".
 */
export function formatWordingResults(results) {
  const groups = (Array.isArray(results) ? results : []).filter((g) => g.wordings?.length > 1);
  if (!groups.length) return "";

  const lines = [
    "\n\nWHICH WORDING WON (Meta rotates an ad's primary texts and headlines and picks per impression):",
  ];
  for (const g of groups) {
    const label = g.field === "headline" ? "headline" : "primary text";
    lines.push(`\n- ${g.adName || g.adId} — ${label}, ${g.wordings.length} wordings:`);
    for (const w of g.wordings) {
      let line = `    "${w.text}" | ${w.impressions.toLocaleString()} impr | ${w.clicks} clicks`
        + ` | ${w.ctr.toFixed(2)}% CTR | ${dollars(w.spendCents)}`;
      if (w.conversions) line += ` | ${w.conversions} conv | ${dollars(w.costPerConversionCents)} per conv`;
      if (!w.readable) line += ` | too few impressions to read (needs ${MIN_IMPRESSIONS_TO_READ.toLocaleString()})`;
      lines.push(line);
    }
    if (!g.readable) {
      lines.push("    Not enough delivery yet to say which of these works. Do not call one a winner.");
    }
  }
  return lines.join("\n");
}
