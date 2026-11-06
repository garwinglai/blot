import { describe, it, expect, vi, beforeEach } from "vitest";

const launch = vi.fn(async () => ({ connected: true }));
vi.mock("puppeteer-core", () => ({ default: { launch: (...a) => launch(...a) } }));

/**
 * ⚠️ THE LEAK (2026-11-05): every reload of this file in `next dev` started its own Chrome and never
 * closed the last; 41 were found still running days later. Loading it twice must share one browser,
 * and the local one runs over a pipe so it exits with the server.
 */
describe("the layout browser", () => {
  beforeEach(() => { launch.mockClear(); delete globalThis.__blotAdBrowser; vi.resetModules(); });

  it("is launched once, even when the file is loaded again", async () => {
    const first = await import("../browser");
    await first.getBrowser();
    vi.resetModules();
    const second = await import("../browser");
    await second.getBrowser();
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it("is launched again when the last one died", async () => {
    launch.mockResolvedValueOnce({ connected: false }).mockResolvedValueOnce({ connected: true });
    const { getBrowser } = await import("../browser");
    await getBrowser();
    await getBrowser();
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it("runs over a pipe locally, so it exits with the server", async () => {
    const { getBrowser } = await import("../browser");
    await getBrowser();
    expect(launch.mock.calls[0][0]).toMatchObject({ headless: true, pipe: true });
  });
});
