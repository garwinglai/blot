import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * BotID has two halves and they fail in opposite ways.
 *
 * ⚠️ A route that calls `checkBotId()` without being declared in
 * `instrumentation-client.js` rejects every request in production, real
 * people included, because the client is what attaches the classification
 * headers. Local dev always reports `isBot: false`, so the route looks
 * healthy right up until it ships. That is the failure this file prevents.
 *
 * The reverse — declared but never checked — only wastes a challenge, so it
 * is asserted too but it is the cheap direction.
 */

const API_DIR = resolve(__dirname, "..");
const CLIENT = resolve(__dirname, "../../../instrumentation-client.js");

/** Every route.js under src/app/api. */
function routeFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return entry === "route.js" ? [full] : [];
  });
}

/** src/app/api/tools/[tool]/start/route.js -> /api/tools/[tool]/start */
const urlPath = (file) =>
  `/api${file.slice(API_DIR.length).replace(/\/route\.js$/, "").replace(/\\/g, "/")}`;

/** The declared pattern as a matcher. `*` spans one or more segments; `[slug]` in a real path matches it. */
function matches(pattern, path) {
  const rx = new RegExp(
    `^${pattern
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^/]+(?:/[^/]+)*")}$`,
  );
  return rx.test(path) || rx.test(path.replace(/\[[^\]]+\]/g, "PARAM"));
}

const declared = [...readFileSync(CLIENT, "utf8").matchAll(/path:\s*"([^"]+)"/g)].map((m) => m[1]);

// ⚠️ A route can ask through `isBlockedBot` instead of `checkBotId` directly,
// so both spellings count as protection. Matching only one would silently
// blind this test to routes protected the other way.
const PROTECTS = /\b(?:checkBotId|isBlockedBot)\s*\(/;

const checking = routeFiles(API_DIR)
  .filter((f) => PROTECTS.test(readFileSync(f, "utf8")))
  .map(urlPath);

describe("BotID coverage", () => {
  it("declares at least one protected path", () => {
    expect(declared.length).toBeGreaterThan(0);
  });

  /** The dangerous direction: unlisted + checking = 403 for everyone, in production only. */
  it("declares every route that calls checkBotId", () => {
    const undeclared = checking.filter(
      (path) => !declared.some((pattern) => matches(pattern, path.replace(/\[[^\]]+\]/g, "PARAM"))),
    );
    expect(undeclared, `these call checkBotId() but are not in instrumentation-client.js, so they would 403 every real request in production: ${undeclared.join(", ")}`).toEqual([]);
  });

  /** The cheap direction: listed but not checking is a challenge nobody reads. */
  it("checks in every route it declares", () => {
    const unchecked = declared.filter(
      (pattern) => !checking.some((path) => matches(pattern, path.replace(/\[[^\]]+\]/g, "PARAM"))),
    );
    expect(unchecked, `declared in instrumentation-client.js but no route calls checkBotId(): ${unchecked.join(", ")}`).toEqual([]);
  });
});
