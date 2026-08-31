import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getAppUrl } from "../resend";

/**
 * The regression this locks: a dev machine's `NEXT_PUBLIC_APP_URL` is
 * `https://localhost:3000`, and it used to be copied straight into free-tool
 * verify links. Those links leave for a real inbox, so the recipient clicked
 * through to their own machine and the analysis never ran.
 */
describe("getAppUrl", () => {
  const saved = { app: process.env.NEXT_PUBLIC_APP_URL, vercel: process.env.VERCEL_URL };

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.VERCEL_URL;
  });

  afterEach(() => {
    if (saved.app === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = saved.app;
    if (saved.vercel === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = saved.vercel;
  });

  it("uses the configured public origin", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://blot.dev";
    expect(getAppUrl()).toBe("https://blot.dev");
  });

  it("drops a trailing slash so links do not double up", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://blot.dev/";
    expect(getAppUrl()).toBe("https://blot.dev");
  });

  it.each([
    "https://localhost:3000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://0.0.0.0:3000",
  ])("refuses %s and falls back to the real site", (local) => {
    process.env.NEXT_PUBLIC_APP_URL = local;
    expect(getAppUrl()).toBe("https://blot.dev");
  });

  it("prefers the deployment URL over the fallback when localhost is configured", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://localhost:3000";
    process.env.VERCEL_URL = "blot-preview.vercel.app";
    expect(getAppUrl()).toBe("https://blot-preview.vercel.app");
  });

  it("does not mistake a real host that merely contains 'localhost'", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://localhost.blot.dev";
    expect(getAppUrl()).toBe("https://localhost.blot.dev");
  });
});
