import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readTutorialHint, writeTutorialHint } from "../tutorialHint";

/**
 * ⚠️ THE STORAGE-ONLY VERSION OF THIS SHIPPED AND DID NOTHING, WHICH IS WHY THE
 * URL CASE IS PINNED FIRST. The note was written in OnboardingFlow.handleComplete
 * — the /signup FALLBACK path — while everybody actually arrives through /start,
 * signs up, and comes back via /auth/callback, a server redirect that cannot
 * touch localStorage. So the one landing with the worst flash was the one landing
 * the hint never covered, and the loading state simply never appeared.
 */

const store = new Map();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  });
  vi.stubGlobal("window", { location: { search: "" } });
});

afterEach(() => vi.unstubAllGlobals());

const at = (search) => { window.location.search = search; };

describe("knowing a walkthrough is coming before the fetch answers", () => {
  it("is false for an ordinary load", () => {
    expect(readTutorialHint()).toBe(false);
  });

  /**
   * ⚠️ THE REAL SIGNUP LANDING. /auth/callback appends this on exactly the branch
   * that claims the lead, and claiming the lead is what enrols the tutorial — so
   * the parameter and the enrolment are decided by the same `if`.
   */
  it("reads the first landing out of the signup redirect", () => {
    at("?welcome=1");
    expect(readTutorialHint()).toBe(true);
  });

  it("ignores a welcome that is not set", () => {
    at("?welcome=0");
    expect(readTutorialHint()).toBe(false);
    at("?panel=campaigns");
    expect(readTutorialHint()).toBe(false);
  });

  /** A reload mid-tutorial has no parameter, so storage carries it. */
  it("remembers across a reload with no parameter", () => {
    writeTutorialHint(true);
    expect(readTutorialHint()).toBe(true);
  });

  it("forgets once the tutorial is finished", () => {
    writeTutorialHint(true);
    writeTutorialHint(false);
    expect(readTutorialHint()).toBe(false);
  });

  /**
   * ⚠️ EVERY FAILURE DEGRADES TO THE ORDINARY PRODUCT. A browser that throws on
   * storage (private mode, blocked site data) must not produce a loading screen
   * with nothing to clear it.
   */
  it("says no when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    });
    expect(readTutorialHint()).toBe(false);
    expect(() => writeTutorialHint(true)).not.toThrow();
  });

  /** The parameter still wins when storage is unavailable. */
  it("still reads the URL when storage throws", () => {
    at("?welcome=1");
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => {},
      removeItem: () => {},
    });
    expect(readTutorialHint()).toBe(true);
  });
});
