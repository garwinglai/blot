/**
 * One headless Chromium per server instance, for turning a designed ad's HTML into pixels.
 *
 * On Vercel the binary comes from @sparticuz/chromium. Locally it is the Chrome already on
 * the machine (CHROME_PATH, or the macOS default), since the Lambda build does not run on a Mac.
 */
import puppeteer from "puppeteer-core";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * ⚠️ ONE BROWSER PER PROCESS, NOT PER COPY OF THIS FILE (2026-11-05). In `next dev` each route bundle
 * and each hot reload loads this file again, and a module-level variable started a new Chrome every
 * time without closing the last: one dev server had 5 open after 37 minutes, and 41 more from past
 * servers were still running days later (~3 GB, the Mac swapping until ads took 5+ minutes). The
 * browser is kept on globalThis, which every copy shares.
 */
const shared = (globalThis.__blotAdBrowser ??= { launching: null });

async function launch() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const { default: chromium } = await import("@sparticuz/chromium");
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }
  // ⚠️ OVER A PIPE, SO IT DIES WITH THE SERVER: Chrome talking over a pipe exits when the pipe
  // closes, which happens however the server stops (Ctrl-C, a crash, a kill), so none is left behind.
  return puppeteer.launch({ executablePath: process.env.CHROME_PATH || MAC_CHROME, headless: true, pipe: true });
}

/** The shared browser, relaunched if the last one died. */
export async function getBrowser() {
  if (shared.launching) {
    const browser = await shared.launching.catch(() => null);
    if (browser?.connected) return browser;
  }
  shared.launching = launch();
  return shared.launching;
}

/**
 * Start the browser now, for a draw that needs it in a few seconds. Never throws; the draw that
 * follows launches again if this one failed. Not under the test runner, where the draw is mocked
 * and a real Chrome would be left running.
 */
export function warmBrowser() {
  if (process.env.VITEST) return;
  getBrowser().catch(() => {});
}
