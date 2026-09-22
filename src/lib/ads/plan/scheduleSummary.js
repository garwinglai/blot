/**
 * When a campaign's ad sets run — read the one way, by everyone.
 *
 * ⚠️ META KEEPS THE FLIGHT ON THE AD SET, AND THE CAMPAIGN'S COPY IS A ROLLUP. Meta's own
 * docs say it plainly: "At the campaign level, start_time is a read only field. You can
 * setup start_time at the ad set level", and the campaign's start_time/stop_time are a
 * "merging of the start_times/stop_times for the ad sets belonging to this campaign". So a
 * campaign-level write is not a write — it is accepted and dropped, which is exactly what
 * the Setup tab's Schedule field was doing.
 *
 * ⚠️ WHY META PUTS IT THERE, BECAUSE IT DECIDES THE UI. The ad set is the delivery unit —
 * budget, audience, placements, bid and flight all belong to the thing being delivered — and
 * the per-ad-set flight is a real lever: prospecting starts on day one while retargeting
 * starts on day seven, once there is a pixel pool worth retargeting; a promo ad set runs a
 * sale weekend beside an evergreen one. Dayparting is per ad set for the same reason.
 *
 * ⚠️ THE PLAN'S OWN `schedule` IS THE FALLBACK, NOT DEAD. Every plan built before this had
 * one flight stored at plan level, and the strategist still proposes one there. An ad set
 * with no schedule of its own runs the plan's, so those plans behave exactly as they did and
 * completeness keeps asking one question instead of N.
 *
 * Pure — no IO, no React. That is what lets push, the editors, the rollup and the launch
 * review all read the same answer.
 */

/** A schedule in its four parts, whichever of them are stored. */
export function normalizeSchedule(schedule) {
  const startDate = schedule?.start_date || null;
  const endDate = schedule?.end_date || null;
  const durationDays = schedule?.duration_days ?? null;
  // Ongoing is the ABSENCE of both, never a stored flag — see strategist/proposePlanDocument.
  const isOngoing = endDate == null && durationDays == null;
  return { startDate, endDate, durationDays, isOngoing };
}

/**
 * The flight THIS ad set actually runs on: its own, else the plan's.
 *
 * ⚠️ `undefined` AND `null` MEAN DIFFERENT THINGS AND BOTH FALL BACK. An ad set that has
 * never been given dates carries no key at all; one whose dates were cleared carries null.
 * Neither is "runs on no schedule" — Meta has no such state — so both take the plan's.
 */
export function effectiveAdSetSchedule(planData, adSet) {
  return adSet?.schedule || planData?.schedule || null;
}

/**
 * What the CAMPAIGN row shows: the flight if every ad set agrees, otherwise that they don't.
 *
 * ⚠️ IT NEVER SHOWS ONE AD SET'S DATES AS THE CAMPAIGN'S. That is the failure the campaign
 * field had in the first place — a single number standing for several, with no sign that the
 * others disagreed. A campaign whose ad sets run different flights has no single answer, and
 * saying so sends the reader to the ad set, which is where the answer is.
 */
export function campaignScheduleSummary(planData, adSets = []) {
  const list = Array.isArray(adSets) ? adSets : [];
  if (!list.length) return formatSchedule(planData?.schedule);
  const keys = new Set(
    list.map((a) => {
      const n = normalizeSchedule(effectiveAdSetSchedule(planData, a));
      return `${n.startDate}|${n.endDate}|${n.durationDays}`;
    }),
  );
  if (keys.size > 1) return `Varies by ad set · ${list.length} flights`;
  return formatSchedule(effectiveAdSetSchedule(planData, list[0]));
}

/** One line for a schedule, in the words the owner would use. */
export function formatSchedule(schedule) {
  const n = normalizeSchedule(schedule);
  if (!n.startDate) {
    // No explicit start date is the COMMON, complete case: campaigns push to
    // Meta paused and begin when the user activates them. A duration alone is a
    // real schedule ("starts on launch, runs N days") — only show "—" when
    // there's no duration either (genuinely unset).
    if (n.durationDays != null) return `Starts when you launch · ${n.durationDays} days`;
    return "—";
  }
  if (n.isOngoing) return `${formatHuman(n.startDate)} · runs until you pause`;
  if (n.endDate) return `${formatHuman(n.startDate)} – ${formatHuman(n.endDate)} · ${n.durationDays} days`;
  return `${formatHuman(n.startDate)} · ${n.durationDays} days`;
}

function formatHuman(iso) {
  if (!iso) return "";
  try {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  } catch { return iso; }
}
