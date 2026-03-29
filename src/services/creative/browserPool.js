import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium-min";

let browserPromise = null;

/**
 * Lazy singleton Puppeteer browser for serverless rendering.
 * Reuses a single browser instance across invocations within
 * the same Lambda / serverless container lifetime.
 */
export async function getBrowser() {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(
        "https://github.com/nicholasgasior/chromium-binaries/releases/download/v131.0.6778.204/chromium-v131.0.6778.204-pack.tar"
      ),
      headless: "shell",
      defaultViewport: null,
    });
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
