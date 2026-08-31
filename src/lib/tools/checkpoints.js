/**
 * What Blot is going to do, listed before it starts doing it.
 *
 * ⚠️ THE WHOLE LIST PAINTS ON FRAME ONE. A progress list that grows as events
 * arrive tells the reader nothing about how much is left, so a minute-long wait
 * has no shape: every pause looks like it might be the end, or might be a hang.
 * Showing all four up front turns the same minute into three things done and one
 * to go. Same rule as the panels (project_panel_loading_states): the chrome is
 * known in advance, so it should never be the thing being waited for.
 *
 * ⚠️ THE STEP IDS MATCH WHAT THE SERVICES EMIT. `runFreeTool` and the tool
 * services send `{ step: "business" | "parse" | "analysis" }` and the run route
 * sends `"email"`. A label here whose id nothing emits is a checkpoint that never
 * ticks, which is worse than not listing it.
 */

/** What the middle step is called, per tool. The other three are the same everywhere. */
const ANALYSIS_LABEL = {
  landing_page: "Reading your page",
  ad: "Looking at your ad",
  campaign: "Working through your numbers",
};

/**
 * @param {string} tool
 * @param {{ hasCsv?: boolean }} opts
 * @returns {Array<{ step: string, label: string }>}
 */
export function checkpointsFor(tool, { hasCsv = false } = {}) {
  return [
    { step: "business", label: "Checking your website" },
    // ⚠️ ONLY WHEN THERE IS ACTUALLY A FILE. Listing a step that will never run
    // leaves one checkpoint unticked at the end of a successful analysis, which
    // reads as something having gone wrong.
    ...(tool === "campaign" && hasCsv ? [{ step: "parse", label: "Reading your export" }] : []),
    { step: "analysis", label: ANALYSIS_LABEL[tool] || "Analyzing" },
    { step: "email", label: "Emailing your copy" },
  ];
}
