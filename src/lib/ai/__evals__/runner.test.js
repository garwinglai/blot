/**
 * Eval harness — loads every fixture in fixtures/ and runs shape assertions.
 *
 * Default mode: shape-only (no LLM). Verifies prompt structure + tool
 * registry composition. Fast, free, deterministic.
 *
 * Live-LLM mode (EVAL_LIVE=1): future work — actually executes the turn
 * against Claude and asserts on the tool calls + response text.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assembleFromFixture, evaluateAssertions } from "./runner";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURE_DIR = path.join(__dirname, "fixtures");

function loadFixtures() {
  return fs
    .readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const full = path.join(FIXTURE_DIR, f);
      const raw = fs.readFileSync(full, "utf-8");
      return JSON.parse(raw);
    });
}

describe("blot agent eval fixtures", () => {
  const fixtures = loadFixtures();

  it("loads at least 15 fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(15);
  });

  for (const fixture of fixtures) {
    it(`${fixture.name}: ${fixture.description.slice(0, 80)}`, () => {
      const assembled = assembleFromFixture(fixture);
      const { pass, failures } = evaluateAssertions(fixture, assembled);
      if (!pass) {
        const message = [
          `Fixture "${fixture.name}" failed:`,
          ...failures.map((f) => `  - ${f}`),
        ].join("\n");
        throw new Error(message);
      }
      expect(pass).toBe(true);
    });
  }
});
