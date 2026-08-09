import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Guard against tools that are passed but never run.
 *
 * AI SDK v6's `generateObject` takes no `tools` parameter. It destructures the
 * options it knows and hands the rest to `prepareCallSettings`, which picks only
 * `maxOutputTokens`, `temperature`, `topP`, `topK`, the penalties, `seed` and
 * `stopSequences`. A `tools` key lands in that rest object and is dropped on the
 * floor — no throw, no warning, nothing in the response to say the model never
 * had the tool.
 *
 * This bit us on the benchmark research path: two callers asked for
 * `anthropic.tools.webSearch_20250305` alongside a system prompt insisting on
 * cited 2025-2026 sources, and the model was answering from training data with no
 * search available. Both had a "return no sources rather than invent them" rule,
 * so the failure surfaced as thin benchmarks rather than a crash.
 *
 * The billing angle, and why this test lives here: a provider-executed tool is
 * spend our meters cannot see. Anthropic's server-side web search bills per
 * search ON TOP of tokens, and nothing in LLM_PRICES or meterCoverage can find
 * it — the router only ever sees a token count. So a `tools` key on a
 * generateObject call is either dead weight or, the day someone "fixes" it by
 * moving to generateText, an unmetered provider charge. Both start here.
 *
 * Use `generateTextWithFallback` (which does support tools) and price the
 * provider-executed ones explicitly.
 */

const SRC = join(process.cwd(), "src");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__" || name === "__evals__" || name === "__fixtures__") continue;
      walk(full, out);
    } else if (name.endsWith(".js") || name.endsWith(".jsx")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Find `generateObjectWithFallback(...)` calls whose argument list contains a
 * `tools:` key. Brace-matched from the call site rather than regexed across the
 * whole file, so a `tools:` belonging to some unrelated object elsewhere in the
 * same file is not a false positive.
 */
function objectCallsPassingTools(body) {
  const hits = [];
  const CALL = /generateObjectWithFallback\s*\(/g;
  let m;
  while ((m = CALL.exec(body))) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    const start = i;
    for (; i < body.length; i++) {
      if (body[i] === "(") depth++;
      else if (body[i] === ")") {
        depth--;
        if (depth === 0) break;
      }
    }
    const args = body.slice(start, i);
    if (/(^|[\s,{])tools\s*:/.test(args)) hits.push(args.slice(0, 80));
  }
  return hits;
}

const offenders = walk(SRC)
  .map((f) => ({ rel: relative(SRC, f).split("\\").join("/"), body: readFileSync(f, "utf8") }))
  .filter((f) => f.body.includes("generateObjectWithFallback"))
  .filter((f) => objectCallsPassingTools(f.body).length > 0)
  .map((f) => f.rel);

describe("no tools passed to a call that cannot run them", () => {
  it("finds generateObjectWithFallback call sites at all (guards the scan itself)", () => {
    const callers = walk(SRC).filter((f) =>
      /generateObjectWithFallback\s*\(/.test(readFileSync(f, "utf8")),
    );
    expect(callers.length).toBeGreaterThan(3);
  });

  it("has no generateObject call site passing tools the SDK will drop", () => {
    expect(
      offenders,
      "generateObject takes no `tools` — the SDK drops the key silently, so the model "
        + "never gets the tool and any prompt depending on it answers from training data. "
        + "Switch to generateTextWithFallback, and price any provider-executed tool "
        + "(e.g. Anthropic web search, billed per search on top of tokens) in creditConfig.",
    ).toEqual([]);
  });
});
