import { describe, it, expect, beforeEach, vi } from "vitest";

const state = vi.hoisted(() => ({ verdict: { isBot: false }, thrown: null }));

vi.mock("botid/server", () => ({
  checkBotId: async () => {
    if (state.thrown) throw state.thrown;
    return state.verdict;
  },
}));

const load = async (enforce) => {
  vi.resetModules();
  if (enforce === undefined) delete process.env.BOTID_ENFORCE;
  else process.env.BOTID_ENFORCE = enforce;
  return (await import("../botGate")).isBlockedBot;
};

/** Only the header matters to the gate, so that is all a request needs to be. */
const request = (headers = {}) => ({ headers: { get: (k) => headers[k] ?? null } });

beforeEach(() => {
  state.verdict = { isBot: false };
  state.thrown = null;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("botGate — a human", () => {
  it("lets them through", async () => {
    const isBlockedBot = await load();
    expect(await isBlockedBot(request(), "onboarding/lead")).toBe(false);
  });
});

/**
 * ⚠️ THE OUTAGE THIS EXISTS FOR. `checkBotId()` reports "this is a bot" and
 * "I could not tell" as the same `isBot: true`, and the routes used to 403 on
 * both. That took every public endpoint down at once and left no way to count
 * who was turned away, because the refusal happens before anything is written.
 */
describe("botGate — a bot verdict", () => {
  beforeEach(() => {
    state.verdict = { isBot: true };
  });

  it("does NOT block by default, because the verdict is not trustworthy yet", async () => {
    const isBlockedBot = await load();
    expect(await isBlockedBot(request(), "onboarding/lead")).toBe(false);
  });

  it("blocks once BOTID_ENFORCE is switched on, with no code change", async () => {
    const isBlockedBot = await load("true");
    expect(await isBlockedBot(request(), "onboarding/lead")).toBe(true);
  });

  it("treats any value other than the exact string 'true' as off", async () => {
    for (const value of ["1", "yes", "TRUE", ""]) {
      const isBlockedBot = await load(value);
      expect(await isBlockedBot(request(), "onboarding/lead")).toBe(false);
    }
  });

  /**
   * The whole reason it logs. A missing header says the browser never ran the
   * challenge (our wiring); a present one says Vercel judged the visitor (their
   * verdict). Two different problems that are otherwise indistinguishable.
   */
  it("records whether the challenge header arrived, which says which bug it is", async () => {
    const isBlockedBot = await load();

    await isBlockedBot(request(), "onboarding/lead");
    expect(console.warn.mock.calls[0][0]).toContain('"challengeHeader":"MISSING"');

    console.warn.mockClear();
    await isBlockedBot(request({ "x-is-human": "{}" }), "onboarding/lead");
    expect(console.warn.mock.calls[0][0]).toContain('"challengeHeader":"present"');
  });

  it("names the route so six endpoints are not one indistinguishable line", async () => {
    const isBlockedBot = await load();
    await isBlockedBot(request(), "giveaway/apply");
    expect(console.warn.mock.calls[0][0]).toContain("giveaway/apply");
  });
});

/**
 * ⚠️ checkBotId() THROWS when the OIDC token is missing. An unreachable bouncer
 * must not take the door off its hinges.
 */
describe("botGate — the check itself fails", () => {
  it("allows the request rather than 500ing the endpoint", async () => {
    state.thrown = new Error("VERCEL_OIDC_TOKEN is not set");
    const isBlockedBot = await load("true");
    expect(await isBlockedBot(request(), "contact")).toBe(false);
  });

  it("says so, so a silent outage cannot hide in the allow path", async () => {
    state.thrown = new Error("VERCEL_OIDC_TOKEN is not set");
    const isBlockedBot = await load("true");
    await isBlockedBot(request(), "contact");
    expect(console.error).toHaveBeenCalled();
  });
});
