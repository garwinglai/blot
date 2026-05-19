/**
 * Live-LLM eval test — opt-in via EVAL_LIVE=1.
 *
 * Default vitest runs SKIP this entire suite so CI stays free. Set EVAL_LIVE=1
 * to enable. Optionally EVAL_MODEL=sonnet for the final validation pass.
 * EVAL_FIXTURE=NN-name to run a single fixture for fast iteration.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  runFixtureLive,
  evaluateLiveAssertions,
  isLiveEvalEnabled,
  resolveEvalModel,
} from "./liveRunner";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURE_DIR = path.join(__dirname, "fixtures");

function loadFixtures() {
  const all = fs
    .readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, f), "utf-8")));
  const only = process.env.EVAL_FIXTURE;
  return only ? all.filter((fx) => fx.name.includes(only)) : all;
}

const live = isLiveEvalEnabled();
const { name: modelName } = resolveEvalModel();
const TIMEOUT_MS = 90_000;

(live ? describe : describe.skip)(`live blot evals (${modelName})`, () => {
  const fixtures = loadFixtures();

  it("loads fixtures with a live block", () => {
    expect(fixtures.length).toBeGreaterThan(0);
    const withLive = fixtures.filter((f) => f.live);
    expect(withLive.length).toBe(fixtures.length);
  });

  for (const fixture of fixtures) {
    it(
      `${fixture.name}: ${fixture.description.slice(0, 80)}`,
      async () => {
        const runOut = await runFixtureLive(fixture);
        const { pass, failures } = evaluateLiveAssertions(fixture, runOut);
        if (!pass) {
          const message = [
            `Fixture "${fixture.name}" failed (${modelName}):`,
            ...failures.map((f) => `  - ${f}`),
            `  toolNames: ${runOut.toolNames.join(", ") || "(none)"}`,
            `  text: ${JSON.stringify((runOut.text || "").slice(0, 300))}`,
          ].join("\n");
          throw new Error(message);
        }
        expect(pass).toBe(true);
      },
      TIMEOUT_MS
    );
  }
});
