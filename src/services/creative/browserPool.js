import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium-min";

let browserPromise = null;

// The serverless build downloads a LINUX chromium. It cannot execute on macOS
// or Windows, so a dev machine has to launch its own installed Chrome instead —
// otherwise every renderer path (design_ad, capture_product_screenshot, the ad
// batch renderer) fails locally with a confusing exec-format error and the
// feature can only be tested in production.
const LOCAL_CHROME_PATHS = {
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ],
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ],
};

const SERVERLESS_CHROMIUM_PACK =
  "https://github.com/nicholasgasior/chromium-binaries/releases/download/v131.0.6778.204/chromium-v131.0.6778.204-pack.tar";

/** True on Vercel/Lambda, where the bundled Linux chromium is the right choice. */
function isServerless() {
  return Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);
}

/** First Chrome-like binary that exists on this machine, or null. */
async function findLocalChrome() {
  if (process.env.CHROME_EXECUTABLE_PATH) return process.env.CHROME_EXECUTABLE_PATH;
  const { existsSync } = await import("fs");
  for (const path of LOCAL_CHROME_PATHS[process.platform] || []) {
    if (existsSync(path)) return path;
  }
  return null;
}

/**
 * Lazy singleton Puppeteer browser.
 *
 * Serverless reuses one instance across invocations in the same container
 * lifetime; locally it drives your installed Chrome. Set CHROME_EXECUTABLE_PATH
 * to point at a specific binary.
 */
export async function getBrowser() {
  if (!browserPromise) {
    browserPromise = (async () => {
      if (!isServerless()) {
        const executablePath = await findLocalChrome();
        if (executablePath) {
          return puppeteer.launch({
            executablePath,
            headless: true,
            args: ["--no-sandbox", "--disable-setuid-sandbox"],
            defaultViewport: null,
          });
        }
        // Say what to do rather than failing with an exec-format error twenty
        // frames deep inside puppeteer.
        throw new Error(
          "No local Chrome found for rendering. Install Google Chrome, or set "
          + "CHROME_EXECUTABLE_PATH to a Chrome/Chromium binary.",
        );
      }
      return puppeteer.launch({
        args: chromium.args,
        executablePath: await chromium.executablePath(SERVERLESS_CHROMIUM_PACK),
        headless: "shell",
        defaultViewport: null,
      });
    })();

    // A failed launch must not be cached, or every later render in this process
    // rejects with the first error even after Chrome becomes available.
    browserPromise.catch(() => { browserPromise = null; });
  }
  return browserPromise;
}

/**
 * Close the shared browser instance and release resources.
 * Call on container shutdown or when rendering is complete.
 */
export async function closeBrowser() {
  if (browserPromise) {
    const browser = await browserPromise;
    await browser.close();
    browserPromise = null;
  }
}
