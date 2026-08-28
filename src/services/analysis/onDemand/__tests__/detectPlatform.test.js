import { describe, it, expect } from "vitest";
import { detectPlatform, platformLine } from "../detectPlatform";

/**
 * ⚠️ THE FAILURE THIS PREVENTS IS ADVICE NOBODY CAN FOLLOW. Asked how to speed up a page, Blot
 * answered with HTML — the only answer available to something that does not know whether the owner
 * has a theme setting, a checkbox, or a codebase. The same fix is a two-minute toggle on Shopify
 * and a developer ticket on a custom build.
 *
 * ⚠️ AND THE FAILURE THIS MUST NOT INTRODUCE IS A CONFIDENT WRONG STACK. Sending a Webflow user to
 * edit theme.liquid is worse than the generic advice it replaces, so every signal here is something
 * a platform puts in its OWN markup, and "I cannot tell" stays a first-class answer.
 */
describe("what the page says it is built on", () => {
  it("reads a hosted store off its own CDN", () => {
    expect(detectPlatform('<script src="https://cdn.shopify.com/s/files/x.js">').platform).toBe("Shopify");
    expect(detectPlatform('<img src="https://static.wixstatic.com/media/a.png">').platform).toBe("Wix");
    expect(detectPlatform('<div class="sqs-block"></div>').platform).toBe("Squarespace");
  });

  it("reads a site builder off the attributes it stamps on the page", () => {
    expect(detectPlatform('<html data-wf-page="123">').platform).toBe("Webflow");
    expect(detectPlatform('<div data-framer-name="Hero">').platform).toBe("Framer");
  });

  /** The platform naming itself beats a hostname an asset could have been borrowed from. */
  it("believes the generator tag over the markup", () => {
    expect(detectPlatform("<html><body>nothing</body></html>", { generator: "Webflow" }).platform).toBe("Webflow");
  });

  /** WordPress carrying a store is a different set of settings screens from WordPress alone. */
  it("separates WooCommerce from plain WordPress", () => {
    expect(detectPlatform('<link href="/wp-content/x.css">').platform).toBe("Wordpress");
    expect(detectPlatform('<link href="/wp-content/plugins/woocommerce/x.css">').platform).toBe("WooCommerce");
  });

  /**
   * ⚠️ ORDER IS LOAD-BEARING. A WordPress site with a Shopify buy button carries both fingerprints.
   * The hosted store wins because that is what the ad points at and what the owner would be editing.
   */
  it("prefers the store over the CMS when a page carries both", () => {
    expect(detectPlatform('<link href="/wp-content/x.css"><script src="https://cdn.shopify.com/a.js">').platform)
      .toBe("Shopify");
  });

  /** ⚠️ A GUESS IS WORSE THAN A BLANK. Null is the answer the callers are built around. */
  it("says nothing rather than guessing at a custom build", () => {
    expect(detectPlatform('<html><body><h1>Hello</h1></body></html>')).toBe(null);
    expect(detectPlatform(null)).toBe(null);
    expect(detectPlatform("", { generator: "Some CMS We Do Not Know" })).toBe(null);
  });
});

/**
 * ⚠️ NOT KNOWING MEANS DIFFERENT THINGS IN A CONVERSATION AND IN A REPORT. Chat can spend a turn
 * asking and every later fix becomes actionable. A written finding has nobody to answer, so an
 * instruction to "ask" there produces a finding that interrogates the owner instead of helping.
 */
describe("what a model is told to do about it", () => {
  it("names the platform and points at its own controls", () => {
    const line = platformLine("Shopify");
    expect(line).toMatch(/Shopify/);
    expect(line).toMatch(/not code/i);
  });

  it("tells chat to ask rather than guess", () => {
    const line = platformLine(null, { canAsk: true });
    expect(line).toMatch(/ASK/);
    expect(line).toMatch(/guessing wrong is worse/i);
  });

  it("tells a one-shot report to give the outcome instead of asking", () => {
    const line = platformLine(null, { canAsk: false });
    expect(line).not.toMatch(/ASK/);
    expect(line).toMatch(/outcomes/i);
  });
});

/**
 * ⚠️ THE LIST STARTED AS STORES AND SITE BUILDERS, WHICH IS WHERE A BUSINESS'S WEBSITE LIVES AND
 * NOT WHERE ITS PAID LANDING PAGES DO. People who buy traffic for a living disproportionately run
 * ClickFunnels, Unbounce, Instapage, Leadpages, Kajabi and GoHighLevel — tools that exist for this
 * exact job. Reading one of those as "unknown" hands the owner a developer instruction for a
 * product whose entire selling point is that it needs no developer.
 */
describe("the tools people actually build paid landing pages on", () => {
  it("recognises the funnel and landing page builders", () => {
    expect(detectPlatform('<script src="https://assets.clickfunnels.com/x.js">').platform).toBe("ClickFunnels");
    expect(detectPlatform('<div class="ub-content">').platform).toBe("Unbounce");
    expect(detectPlatform('<img src="https://instapagecdn.com/a.png">').platform).toBe("Instapage");
    expect(detectPlatform('<script src="https://lpcdn.co/x.js">').platform).toBe("Leadpages");
    expect(detectPlatform('<img src="https://kajabi-cdn.com/a.png">').platform).toBe("Kajabi");
    expect(detectPlatform('<script src="https://widgets.leadconnectorhq.com/x.js">').platform).toBe("GoHighLevel");
  });

  /**
   * ⚠️ ORDER. A funnel page can embed a store's checkout or point at one, so both fingerprints show
   * up — and the builder is the thing the owner would actually be editing.
   */
  it("prefers the builder over a store it embeds", () => {
    expect(detectPlatform('<script src="https://cdn.shopify.com/buy.js"></script><div class="ub-content">').platform)
      .toBe("Unbounce");
  });
});
