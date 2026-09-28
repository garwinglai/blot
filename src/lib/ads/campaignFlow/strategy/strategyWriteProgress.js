/**
 * Checklist rows for the turn that writes the strategy, read off the strategy as it streams.
 *
 * That turn is one model call that runs for minutes, and it used to show one row the whole
 * time. The strategy is streamed as the propose_strategy tool's input, so each section
 * starting to arrive is real progress: a row names the part being written, and each ad gets
 * its own row once its angle is written out. Rows are never predicted, and only the first
 * write gets them: a rewrite after the numbers check has its own status.
 */
import { createResearchProgress } from "../research/researchProgress";

const TOOL = "propose_strategy";
const THINKING = "Thinking through what the research found";

/** Top-level keys only: none of these names a field nested anywhere in the schema. */
const SECTIONS = [
  ["findings", "Picking out the findings the strategy rests on"],
  ["objective", "Choosing the campaign type and budget"],
  ["goal_cost_per_result_cents", "Setting what a result should cost"],
  ["buyer", "Working out who the ads speak to"],
  ["test_plan", "Deciding what the test compares"],
  ["duration_days", "Choosing the window to watch it over"],
  ["audience", "Choosing who Meta shows the ads to"],
  ["structure", "Deciding how the ad sets split the budget"],
  ["watch_plan", "Planning how to run it once it's live"],
  ["opening", "Writing up the summary"],
  ["fix_before_launch", "Listing what to fix before launch"],
];

/** A key opening after `{` or `,`. Inside a string its quotes arrive escaped, so prose never matches. */
const keyPattern = (key) => new RegExp(`[{,]\\s*"${key}"\\s*:`, "g");
const PATTERNS = SECTIONS.map(([key, label]) => ({ key, label, re: keyPattern(key) }));
/** An ad's angle, once its closing quote has arrived. */
const ANGLE = /[{,]\s*"angle"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
/** How far back a scan starts, so a key split across two deltas is still found. */
const OVERLAP = 64;

const unescape = (raw) => { try { return JSON.parse(`"${raw}"`); } catch { return raw; } };

export function createStrategyWriteProgress({ now } = {}) {
  let latest = null;
  const progress = createResearchProgress((event) => { latest = event.steps; }, { now });
  let stage = "before";
  let inputId = null;
  let text = "";
  let active = null;
  let angleFrom = 0;
  let ads = 0;
  const seen = new Set();

  const move = (key, label) => {
    if (active) progress.done(active);
    progress.start(key, label);
    active = key;
  };

  function read(from) {
    const found = [];
    for (const { key, label, re } of PATTERNS) {
      if (seen.has(key)) continue;
      re.lastIndex = from;
      const m = re.exec(text);
      if (m) found.push({ at: m.index, key, label });
    }
    ANGLE.lastIndex = angleFrom;
    for (const m of text.matchAll(ANGLE)) {
      ads += 1;
      angleFrom = m.index + m[0].length;
      found.push({ at: m.index, key: `ad:${ads}`, label: `Writing ad ${ads}: ${unescape(m[1])}` });
    }
    found.sort((a, b) => a.at - b.at).forEach(({ key, label }) => { seen.add(key); move(key, label); });
  }

  const finish = () => {
    if (active) progress.done(active);
    active = null;
    stage = "written";
  };

  return {
    /** Returns the rows to send when this part changed them, else null. */
    feed(part) {
      latest = null;
      if (stage === "written") return null;
      if (part.type === "reasoning-delta" && stage === "before" && !active) move("thinking", THINKING);
      else if (part.type === "tool-input-start" && part.toolName === TOOL && stage === "before") {
        if (active) progress.done(active);
        active = null;
        stage = "writing";
        inputId = part.id;
      } else if (part.type === "tool-input-delta" && stage === "writing" && part.id === inputId) {
        const from = Math.max(0, text.length - OVERLAP);
        text += part.delta || "";
        read(from);
      } else if ((part.type === "tool-input-end" && part.id === inputId) || (part.type === "tool-call" && part.toolName === TOOL)) finish();
      return latest;
    },
  };
}
