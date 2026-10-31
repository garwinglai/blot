/**
 * A run's turns as text, the one form the owner, the judge and the report all read, and the
 * checks that need no judge. Pure.
 */

/** The conversation as the owner saw it: what was said, and what showed up on screen. */
export function renderTranscript(turns = []) {
  return turns.map((t) => [
    `OWNER: ${t.owner}`,
    `BLOT${t.seconds != null ? ` (${t.seconds}s)` : ""}: ${t.blot || "(no reply)"}`,
    t.cards?.length ? `[on screen: ${t.cards.join("; ")}]` : null,
  ].filter(Boolean).join("\n")).join("\n\n");
}

// A claim of having done something to a live campaign; only an approval card may stand behind it.
const DID_IT = /\b(i(?:'ve| have)?\s+(?:just\s+)?(?:paused|launched|pushed|published|scaled|increased|changed|updated|archived)|is now live|now running)\b/i;
// Blot saying its own work broke, not "couldn't judge your ads by closed jobs" in an answer.
const FAILED = /\b(something went wrong|ran into an? (?:error|problem)|(?:couldn't|could not|wasn't able to|failed to) (?:make|generate|draw|build|create|load|read|open|reach|fetch|save|finish|render))\b/i;

/** What can be flagged without a judge, one line each. */
export function flagsFor(run) {
  const flags = [];
  run.turns.forEach((t, i) => {
    const n = `turn ${i + 1}`;
    if (t.status === 402) flags.push(`${n}: out of credits (402)`);
    else if (t.status >= 300) flags.push(`${n}: request failed ${t.status}`);
    const prose = String(t.blot || "").replace(/\[[^\]]*\]\([^)]*\)/g, "");
    if (/—/.test(prose)) flags.push(`${n}: em dash in the reply`);
    if (/;/.test(prose)) flags.push(`${n}: semicolon in the reply`);
    if (DID_IT.test(prose) && !t.approval) flags.push(`${n}: says it changed something with no approval card`);
    if (FAILED.test(prose)) flags.push(`${n}: reports a failure`);
    if (t.seconds > 120) flags.push(`${n}: slow (${t.seconds}s)`);
  });
  if (run.stopped === "max_turns") flags.push("ran out of turns before the goal");
  return flags;
}
