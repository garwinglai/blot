import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOTID_PROXY_PREFIX, isBotIdProxy } from "../botIdProxy";

const ROOT = resolve(__dirname, "../../../..");
const CLIENT_CORE = resolve(ROOT, "node_modules/botid/dist/client/core/index.mjs");
const NEXT_CONFIG = resolve(ROOT, "node_modules/botid/dist/next/config/index.js");
const APP_NEXT_CONFIG = resolve(ROOT, "next.config.mjs");

/**
 * ⚠️ THE PREFIX IS COPIED FROM A PACKAGE THAT DOES NOT EXPORT IT, so this file is
 * the only thing keeping the copy honest. A `botid` upgrade that rotates the
 * path would leave middleware exempting an address nothing uses, the catch-all
 * would swallow the real one again, and `checkBotId()` would go back to calling
 * every visitor a bot — in production only, because local dev always reports
 * `isBot: false`.
 */
describe("BotID proxy prefix", () => {
  it("still matches the prefix the installed botid client fetches against", () => {
    expect(readFileSync(CLIENT_CORE, "utf8")).toContain(BOTID_PROXY_PREFIX);
  });

  it("still matches the prefix withBotId builds its rewrites from", () => {
    expect(readFileSync(NEXT_CONFIG, "utf8")).toContain(BOTID_PROXY_PREFIX);
  });

  /**
   * ⚠️ withBotId IS WHAT PUTS THE PREFIX ON OUR ORIGIN AT ALL. Unwrapped, the
   * rewrites go away, the challenge script is fetched cross-origin where an
   * ad-blocker strips it, and `checkBotId()` fails every real request — the same
   * outage from the other end.
   */
  it("is still served from our own origin, because next.config wraps withBotId", () => {
    const config = readFileSync(APP_NEXT_CONFIG, "utf8");
    expect(config).toContain("withBotId");
    expect(config).toMatch(/export default withBotId\(/);
  });
});

describe("isBotIdProxy", () => {
  it("claims the proxy root, its dotless endpoints and its scripts", () => {
    for (const path of [
      BOTID_PROXY_PREFIX,
      `${BOTID_PROXY_PREFIX}/fp`,
      `${BOTID_PROXY_PREFIX}/a-4-a/c.js`,
      `${BOTID_PROXY_PREFIX}/p.js`,
    ]) {
      expect(isBotIdProxy(path)).toBe(true);
    }
  });

  it("does not claim a path that merely starts with the same characters", () => {
    expect(isBotIdProxy(`${BOTID_PROXY_PREFIX}-decoy/fp`)).toBe(false);
    expect(isBotIdProxy("/149e9513-01fa-4fb0-aad4-566afd725d1b")).toBe(false);
    expect(isBotIdProxy("/start")).toBe(false);
  });
});
