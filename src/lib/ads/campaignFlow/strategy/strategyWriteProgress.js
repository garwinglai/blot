/**
 * Checklist rows for the turn that writes the strategy, read off the strategy as it streams.
 *
 * That turn is one model call that runs for minutes, and it used to show one row the whole
 * time. The strategy is streamed as the propose_strategy tool's input, so each section
 * starting to arrive is real progress: a row names the part being written, and each ad gets
 * its own row once its angle is written out. Rows are never predicted.
 *
 * ⚠️ EVERY WRITE GETS ROWS, NOT ONLY THE FIRST. Most builds are sent back at least once
 * (a schema miss or the numbers check), and the rewrite is the whole strategy typed again:
 * 31s live on 2026-10-02 under a list that was already fully ticked, which read as frozen.
 * A rewrite is its own run (a new runId), so it sits under the step that sent it back, and
 * its rows say "Rewriting" so the list never reads as the turn starting over.
 */
import { createResearchProgress } from "../research/researchProgress";

const TOOL = "propose_strategy";
const THINKING = "Thinking through what the research found";
const FIXING = "Fixing what the check caught";

/** Top-level keys only: none of these names a field nested anywhere in the schema. [key, first write, rewrite] */
const SECTIONS = [
  ["findings", "Picking out the findings the strategy rests on", "Rewriting the findings"],
  ["objective", "Choosing the campaign type and budget", "Rewriting the campaign type and budget"],
  ["buyer", "Working out who the ads speak to", "Rewriting who the ads speak to"],
  ["test_plan", "Deciding what the test compares", "Rewriting what the test compares"],
  ["duration_days", "Choosing the window to watch it over", "Rewriting the window to watch it over"],
  ["audience", "Choosing who Meta shows the ads to", "Rewriting who Meta shows the ads to"],
  ["structure", "Deciding how the ad sets split the budget", "Rewriting how the ad sets split the budget"],
  ["watch_plan", "Planning how to run it once it's live", "Rewriting how to run it once it's live"],
  ["opening", "Writing up the summary", "Rewriting the summary"],
  ["fix_before_launch", "Listing what to fix before launch", "Rewriting what to fix before launch"],
];

/** A key opening after `{` or `,`. Inside a string its quotes arrive escaped, so prose never matches. */
const keyPattern = (key) => new RegExp(`[{,]\\s*"${key}"\\s*:`, "g");
const PATTERNS = SECTIONS.map(([key, first, again]) => ({ key, first, again, re: keyPattern(key) }));
/** An ad's angle, once its closing quote has arrived. */
const ANGLE = /[{,]\s*"angle"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
/** How far back a scan starts, so a key split across two deltas is still found. */
const OVERLAP = 64;

const unescape = (raw) => { try { return JSON.parse(`"${raw}"`); } catch { return raw; } };

/** One write of the strategy: its own run, its own rows. */
function createWrite({ now, rewrite }) {
  let latest = null;
  const progress = createResearchProgress((event) => { latest = event.steps; }, { now });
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
    for (const { key, first, again, re } of PATTERNS) {
      if (seen.has(key)) continue;
      re.lastIndex = from;
      const m = re.exec(text);
      if (m) found.push({ at: m.index, key, label: rewrite ? again : first });
    }
    ANGLE.lastIndex = angleFrom;
    for (const m of text.matchAll(ANGLE)) {
      ads += 1;
      angleFrom = m.index + m[0].length;
      found.push({ at: m.index, key: `ad:${ads}`, label: `${rewrite ? "Rewriting" : "Writing"} ad ${ads}: ${unescape(m[1])}` });
    }
    found.sort((a, b) => a.at - b.at).forEach(({ key, label }) => { seen.add(key); move(key, label); });
  }

  const take = () => { const rows = latest; latest = null; return rows; };
  return {
    get active() { return active; },
    /** The row the write opens on: thinking before the first, fixing before a rewrite. */
    open(key, label) { move(key, label); return take(); },
    feed(delta) {
      const from = Math.max(0, text.length - OVERLAP);
      text += delta || "";
      read(from);
      return take();
    },
    finish() { if (active) progress.done(active); active = null; return take(); },
  };
}

export function createStrategyWriteProgress({ now } = {}) {
  let write = createWrite({ now, rewrite: false });
  let writes = 0;
  let inputId = null;

  return {
    /** Returns the rows to send when this part changed them, else null. */
    feed(part) {
      if (part.type === "reasoning-delta" && writes === 0 && !inputId && !write.active) return write.open("thinking", THINKING);
      if (part.type === "tool-input-start" && part.toolName === TOOL && !inputId) {
        writes += 1;
        inputId = part.id;
        /**
         * ⚠️ THE OPENING ROW STAYS UP UNTIL THE FIRST SECTION REPLACES IT. Ticking it off here
         * sent a list with every row done, and the client reads that as a finished checklist:
         * after a beat it cleared the list and the status line. `move` ticks it off when real
         * work starts. A rewrite opens on its own row for the same reason.
         */
        if (writes === 1) return null;
        write = createWrite({ now, rewrite: true });
        return write.open("fixing", FIXING);
      }
      if (part.type === "tool-input-delta" && part.id === inputId) return write.feed(part.delta);
      if ((part.type === "tool-input-end" && part.id === inputId) || (part.type === "tool-call" && part.toolName === TOOL && inputId)) {
        inputId = null;
        return write.finish();
      }
      return null;
    },
  };
}
