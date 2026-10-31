/**
 * The round as one page: per scenario what happened, what the judge said, what it cost. Pure
 * apart from the caller writing it out.
 */
import { KEYS } from "./rubric";

const avg = (xs) => { const v = xs.filter((x) => typeof x === "number"); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null; };

/** Mean of each rubric key across scored runs, plus the overall mean. */
export function means(scored) {
  const by = Object.fromEntries(KEYS.map((k) => [k, avg(scored.map((s) => s.scores?.[k]))]));
  return { ...by, overall: avg(Object.values(by)) };
}

/** Wins, losses and ties for arm b against arm a. */
export function tally(verdicts) {
  return verdicts.reduce((t, v) => ({ ...t, [v]: (t[v] || 0) + 1 }), { a: 0, b: 0, tie: 0 });
}

const turnStats = (runs) => {
  const secs = runs.flatMap((r) => (r.turns || []).map((t) => t.seconds)).filter(Number.isFinite).sort((x, y) => x - y);
  return { turns: avg(runs.map((r) => r.turns?.length)), p50: secs[Math.floor(secs.length / 2)] ?? null, cost: Math.round(runs.reduce((a, r) => a + (r.costUsd || 0), 0) * 100) / 100 };
};

export function scoreReport(arm, runs, scored) {
  const m = means(scored);
  const s = turnStats(runs);
  const rows = runs.map((r) => {
    const g = scored.find((x) => x.id === r.id);
    if (r.skipped) return `| ${r.id} | skipped: ${r.skipped} | | | |`;
    return `| ${r.id} | ${KEYS.map((k) => g?.scores?.[k] ?? "-").join(" / ")} | ${r.turns.length} | $${r.costUsd} | ${(r.flags || []).join("; ") || ""} |`;
  });
  return [
    `# Yardstick: ${arm}`, "",
    `Overall ${m.overall} · ${KEYS.map((k) => `${k} ${m[k]}`).join(" · ")}`,
    `Turns per scenario ${s.turns} · median turn ${s.p50}s · Blot spend $${s.cost}`, "",
    `| Scenario | ${KEYS.join(" / ")} | Turns | Cost | Flags |`, "|---|---|---|---|---|", ...rows, "",
    "## Why", ...scored.map((g) => `- **${g.id}**: ${g.why} Worst moment: ${g.worst_moment}`),
  ].join("\n");
}

export function compareReport(a, b, results) {
  const t = tally(results.map((r) => r.verdict));
  return [
    `# Yardstick: ${b} vs ${a}`, "",
    `${b} won ${t.b}, ${a} won ${t.a}, tied ${t.tie} (a split verdict across the two orders is a tie)`, "",
    "| Scenario | Verdict | Why |", "|---|---|---|",
    ...results.map((r) => `| ${r.id} | ${r.verdict === "tie" ? "tie" : r.verdict === "a" ? a : b} | ${String(r.why || "").replace(/\|/g, "/")} |`),
  ].join("\n");
}
