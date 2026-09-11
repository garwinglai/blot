/**
 * The template demo, as a timeline.
 *
 * ⚠️ IT IS SCRIPTED AND SPENDS NOTHING. Owner's call 2026-09-10. The alternative
 * was driving the real panel and the real chat, which would bill a generation on
 * every tutorial and could fail mid-demo in front of somebody deciding whether to
 * buy. A demo that sometimes breaks is worse than no demo, and this one is the
 * same every time.
 *
 * ⚠️ NOTHING HERE IS A CLAIM ABOUT THE OWNER'S OWN ACCOUNT. The product is
 * "Your product" and the result is a placeholder frame, not their brand and not a
 * real render. Dressing a canned animation up as their data would be the one lie
 * this walkthrough cannot afford, on the screen where it is showing off.
 *
 * ⚠️ THE STAGES ARE DATA SO THE TIMING CAN BE TESTED WITHOUT A BROWSER. A
 * choreography of nested setTimeouts is untestable and drifts the moment somebody
 * adds a beat; a list with durations can be checked for reaching the end.
 */

/**
 * Where the fake cursor is during each stage, in percent of the demo stage box.
 * Percentages rather than pixels because the modal is responsive and a cursor
 * parked at 240px lands somewhere different on every window.
 */
export const DEMO_STAGES = [
  {
    id: "idle",
    ms: 700,
    cursor: { x: 12, y: 88 },
    caption: "This is Ad templates, in the Creatives panel.",
  },
  {
    id: "reach",
    ms: 900,
    cursor: { x: 26, y: 42 },
    caption: "Pick a layout you like.",
  },
  {
    id: "click",
    ms: 600,
    cursor: { x: 26, y: 42 },
    clicking: true,
    caption: "Copy this template.",
  },
  {
    id: "attached",
    ms: 900,
    cursor: { x: 62, y: 70 },
    caption: "It lands in the chat as a reference.",
  },
  {
    id: "typing",
    ms: 1900,
    cursor: { x: 62, y: 70 },
    // Typed a character at a time. The "@" is what opens the product picker in
    // the real composer, so the demo shows the tag rather than a bare noun.
    types: "Use this for @Your product, lead with the price",
    caption: "Tag your product with @ and say the angle.",
  },
  {
    id: "send",
    ms: 600,
    cursor: { x: 92, y: 70 },
    clicking: true,
    caption: "Send it.",
  },
  {
    id: "generating",
    ms: 2200,
    cursor: null,
    generating: true,
    caption: "I rebuild the layout with your product and your colours.",
  },
  {
    id: "result",
    ms: 0,
    cursor: null,
    result: true,
    caption: "That's the ad. Ask me for changes in the same thread.",
  },
];

export const DEMO_TITLE = "Demo | Copying a template";

/**
 * The stage after this one, or null at the end.
 *
 * ⚠️ THE LAST STAGE HAS `ms: 0` AND NO SUCCESSOR, WHICH IS WHAT MAKES IT HOLD.
 * An earlier shape looped back to the start, and a demo that restarts under
 * somebody still reading the result reads as a bug rather than as a replay. It
 * ends on the finished ad and waits for Done.
 */
export function nextDemoStage(id) {
  const at = DEMO_STAGES.findIndex((s) => s.id === id);
  if (at < 0 || at === DEMO_STAGES.length - 1) return null;
  return DEMO_STAGES[at + 1].id;
}

/** How long the whole thing runs, for anything that needs to say so. */
export const DEMO_TOTAL_MS = DEMO_STAGES.reduce((n, s) => n + s.ms, 0);
