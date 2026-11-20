/**
 * Which of Meta's own delivery words a live campaign is in, so the header says
 * what Ads Manager's Delivery column says.
 *
 * ⚠️ META'S PUBLIC API HAS NO "PREPARING" FIELD. Ads Manager shows Preparing,
 * Learning and Learning limited, but the Graph API only gives us each ad set's
 * learning_stage_info (checked against v25.0, 2026-11-19: `delivery`,
 * `delivery_status`, `delivery_info` are all "nonexisting field"). So:
 *   - Learning / Learning limited are read straight from the ad sets.
 *   - Preparing is the gap before any ad set has a learning stage. Meta shows
 *     it for hours after the first impressions, which is what made a live,
 *     spending campaign look broken next to Ads Manager.
 *   - Preparing is capped at 24 hours. An ad set that never reports a learning
 *     stage must fall back to "Live on Meta", never sit on Preparing forever.
 *
 * Shown after "Live on Meta", never instead of it. Returns null for plain live.
 */
const PREPARING_WINDOW_MS = 24 * 60 * 60 * 1000;

// Ads Manager's own words, shown after "Live on Meta".
export const META_STAGE_LABELS = {
  preparing: "Preparing",
  learning: "Learning",
  learning_limited: "Learning limited",
};

export const META_STAGE_NOTES = {
  preparing: "Meta approved your ads and is finding who to show them to. Numbers can show up before this changes, usually within a day.",
  learning: "Meta is still testing who to show your ads to. Results swing more than usual until this ends.",
  learning_limited: "Not enough results for Meta to finish learning. Results stay less steady until it gets more.",
};

export function metaStage(adsets, startedAt, now = Date.now()) {
  const running = (adsets || []).filter((a) => a.status === "Active");
  if (running.length === 0) return null;
  if (running.some((a) => a.learningStatus === "LEARNING")) return "learning";
  if (running.some((a) => a.learningStatus === "LEARNING_LIMITED")) return "learning_limited";
  if (running.some((a) => a.learningStatus)) return null;

  const started = startedAt ? new Date(startedAt).getTime() : NaN;
  if (Number.isNaN(started)) return null;
  return now - started < PREPARING_WINDOW_MS ? "preparing" : null;
}
