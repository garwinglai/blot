import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Structural guard: a capped scroller INSIDE the conversation must contain its overscroll.
 *
 * ⚠️ WITHOUT IT, A GESTURE AIMED AT THE BOX SILENTLY COSTS THE OWNER THE WHOLE REPLY.
 *
 * useHomeScroll follows the bottom of the chat until the reader moves the viewport UP, and
 * treats ANY upward movement as a deliberate departure — it has to, because distance alone
 * cannot tell the reader's scroll from our own writes (see the warning on `shouldFollow`).
 *
 * A `max-h-… overflow-y-auto` box rendered inside the thread defeats that. When its own
 * scroll runs off the end, the browser CHAINS the remainder to the scroll container behind
 * it. The chat moves a couple of pixels, following switches off, and whatever arrives next
 * lands below the fold with nothing to say it arrived.
 *
 * Live: the thinking checklist (PipelineProgress) is a 7.25rem scroller pinned to the
 * bottom of the thread — directly under the cursor — and it is on screen for the beats that
 * run MINUTES. Wheeling up over it to re-read a finished step stopped the follow, and three
 * or four minutes later the finished ads arrived unseen. It read as "some beats don't
 * scroll" because only the long beats show enough rows for that box to scroll at all.
 *
 * So: every capped scroller under components/features/chat contains its overscroll.
 *
 * THE COMPOSER IS THE ONE DELIBERATE EXCEPTION. It is sticky-bottom INSIDE the scroll
 * container precisely so that wheeling over it scrolls the conversation natively (see the
 * note in ActiveView) — containing it there would break that on purpose.
 */

const CHAT = join(process.cwd(), "src", "components", "features", "chat");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__") continue;
      walk(full, out);
    } else if (full.endsWith(".jsx")) {
      out.push(full);
    }
  }
  return out;
}

// The composer's own textarea + its mirror: chaining to the conversation is the point.
const INTENTIONAL_CHAINING = ["ChatInput/components/ChatInputField.jsx"];

// A capped scroller: a height cap and a y-scroll in the same className. Both orders, since
// `max-h-[320px] overflow-y-auto` and `overflow-y-auto max-h-[60vh]` are both written here.
const CAPPED_SCROLLER = /(max-h-\[[^\]]+\][^"'`]*overflow-(?:y-)?auto|overflow-(?:y-)?auto[^"'`]*max-h-\[[^\]]+\])/g;

// `overscroll-y-contain` may sit either side of the pair, and a conditional className splits
// the run across a ternary, so the containment is looked for in a WINDOW around the match
// rather than inside it. Comments are stripped first, so prose ABOUT overscroll — including
// this file's own explanation, and the long note on PipelineProgress — can never satisfy the
// guard. Same failure mode cacheControlCoverage.test.js had to fix.
const WINDOW = 200;
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const offenders = walk(CHAT).flatMap((file) => {
  const rel = relative(CHAT, file).split("\\").join("/");
  if (INTENTIONAL_CHAINING.some((p) => rel.endsWith(p))) return [];
  const code = stripComments(readFileSync(file, "utf8"));
  return [...code.matchAll(CAPPED_SCROLLER)]
    .filter((m) => {
      const from = Math.max(0, m.index - WINDOW);
      return !code.slice(from, m.index + m[0].length + WINDOW).includes("overscroll");
    })
    .map((m) => `${rel} — ${m[0].trim()}`);
});

describe("capped scrollers inside the conversation contain their overscroll", () => {
  // Guards the scan itself: if the class shape is renamed, the regex matches nothing and
  // this suite would "pass" while checking absolutely nothing.
  it("finds capped scrollers at all", () => {
    const all = walk(CHAT).flatMap((f) => readFileSync(f, "utf8").match(CAPPED_SCROLLER) || []);
    expect(all.length).toBeGreaterThan(0);
  });

  it("has none that would chain into the chat and stop it following", () => {
    expect(offenders).toEqual([]);
  });
});
