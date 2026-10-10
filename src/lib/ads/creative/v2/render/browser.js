/**
 * One headless Chromium per server instance, for turning a designed ad's HTML into pixels.
 *
 * On Vercel the binary comes from @sparticuz/chromium. Locally it is the Chrome already on
 * the machine (CHROME_PATH, or the macOS default), since the Lambda build does not run on a Mac.
 */
import puppeteer from "puppeteer-core";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let launching = null;

async function launch() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const { default: chromium } = await import("@sparticuz/chromium");
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }
  return puppeteer.launch({ executablePath: process.env.CHROME_PATH || MAC_CHROME, headless: true });
}

/** The shared browser, relaunched if the last one died. */
export async function getBrowser() {
  if (launching) {
    const browser = await launching.catch(() => null);
    if (browser?.connected) return browser;
  }
  launching = launch();
  return launching;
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
