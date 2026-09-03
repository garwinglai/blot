/**
 * The competitive set as one time axis: every ad, from today back to its launch.
 *
 * ⚠️ PURE, BECAUSE THE GEOMETRY IS THE ARGUMENT. Bar length IS the claim being
 * made — how long a rival has been willing to keep paying for a message — so
 * getting the scale wrong misstates the evidence rather than looking untidy.
 * None of it needs a DOM.
 *
 * ⚠️ TODAY IS THE LEFT EDGE AND EVERY BAR SHARES IT. Anchoring at the launch
 * date instead gives each bar a different starting x, and the eye then compares
 * left edges rather than lengths. One baseline means length reads directly as
 * durability.
 *
 * ⚠️ THE SHOWN ADS ARE BARS AND THE REST ARE TICKS, AND THAT IS A HEIGHT BUDGET.
 * Storing the whole library means a rival can carry thirty ads; five rivals of
 * thirty at a readable bar height is a four thousand pixel chart. The five ads
 * the report actually prints get labelled bars because they have copy and an
 * angle to name; the others become a single row of marks, which is all cadence
 * needs — you can see a burst of four in March without reading four labels.
 */

/** Whole days between a stored date and now. Null when the date is unusable. */
export function daysRunning(startedOn, now = Date.now()) {
  const t = Date.parse(`${String(startedOn).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86400000));
}

/** Where the durability bar sits. Same 90 days competitorStats calls proven. */
export const PROVEN_DAYS = 90;

/**
 * ⚠️ THE AXIS ENDS JUST PAST THE OLDEST AD, NEVER AT A FIXED WIDTH. A hard
 * ceiling squashes a category whose longest ad is three weeks into the first
 * centimetre, and clips one running five years. Rounded up to a whole month so
 * the gridlines land on labels a reader recognises, and floored at four months
 * so the 90-day rule is never jammed against the right edge.
 */
export function axisSpan(maxDays) {
  const top = Math.max(Number(maxDays) || 0, 120);
  return Math.ceil((top * 1.06) / 30) * 30;
}

/** Month gridlines that fit, thinned so they never crowd. */
export function axisMarks(span) {
  const step = span <= 180 ? 30 : span <= 420 ? 90 : 180;
  const out = [];
  for (let d = step; d <= span; d += step) {
    out.push({ days: d, label: d % 365 === 0 ? `${d / 365}y` : `${Math.round(d / 30)}mo` });
  }
  return out;
}

/**
 * One row per rival, ready to draw.
 *
 * @param {Array} brands — report brands carrying `timeline`
 * @param {number} [limit] — how many labelled bars a rival may have
 * @returns {{span, rows: Array}}
 */
export function slateRows(brands = [], { now = Date.now(), limit = 5 } = {}) {
  const rows = (Array.isArray(brands) ? brands : []).map((b) => {
    /**
     * ⚠️ THE PRE-SIGNUP PAYLOAD HAS NO `timeline`, AND FORGETTING THAT WOULD
     * HAVE EMPTIED THE CHART ON THE FUNNEL. `timeline` is added when a stored
     * run is recomposed from rows; the visitor at /start is looking at the
     * engine's output directly, which carries only the displayed ads. Falling
     * back to those draws the same chart with no ticks, rather than nothing —
     * and nothing, on the one screen whose job is proving Blot did the work, is
     * the worst possible failure.
     */
    const source = b.timeline?.length
      ? b.timeline
      : (b.ads || []).map((a) => ({
        started_on: a.ad_delivery_start_time,
        media_type: a.media_type,
        angle: a.angle,
        displayed: true,
      }));

    const entries = source
      .map((t) => ({ ...t, days: daysRunning(t.started_on, now) }))
      .filter((t) => t.days != null)
      // Longest first, which is the order the report promises everywhere else.
      .sort((x, y) => y.days - x.days);

    const shown = entries.filter((t) => t.displayed).slice(0, limit);
    const rest = entries.filter((t) => !shown.includes(t));

    return {
      page_id: b.page_id,
      name: b.page_name,
      // ⚠️ THE TERM THAT FOUND THEM, NOT A COUNT. "8 live · 8 proven" reads as
      // two facts and answers nothing; which search surfaced a rival is the one
      // thing here a reader cannot work out from the bars.
      sub: [b.link_domain, b.found_by_term && `found by "${b.found_by_term}"`]
        .filter(Boolean).join("  ·  "),
      live: b.stats?.live ?? b.ad_count ?? entries.length,
      bars: shown.map((t, i) => ({
        days: t.days,
        proven: t.days >= PROVEN_DAYS,
        label: `Ad ${i + 1}${t.angle ? ` · ${t.angle}` : ""}`,
      })),
      // Only the marks; a tick has no label and needs no identity.
      ticks: rest.map((t) => t.days),
    };
  }).filter((r) => r.bars.length || r.ticks.length);

  const every = rows.flatMap((r) => [...r.bars.map((x) => x.days), ...r.ticks]);
  const longest = Math.max(0, ...every);

  /**
   * ⚠️ HOW MANY ADS ACTUALLY CROSS THE RULE, BECAUSE THE CHART PROMISES A ZONE.
   * A live run drew five bars of identical length, all short of ninety days,
   * under a rule captioned "PROVEN FROM HERE RIGHT" — forty per cent of the
   * chart was an empty pledge. The caller needs to know the zone is empty so it
   * can say that instead.
   */
  return { span: axisSpan(longest), rows, proven: every.filter((d) => d >= PROVEN_DAYS).length };
}
