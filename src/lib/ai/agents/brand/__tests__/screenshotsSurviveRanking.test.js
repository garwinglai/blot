/**
 * A software business's interface images have to reach the vision call at all.
 *
 * ⚠️ THE GATE THAT MATTERS RUNS BEFORE THE PROMPT. classifyImages scores every
 * candidate by URL, sorts, and sends only the top 20 to Claude. Every rule in that
 * scorer was written for physical commerce — it rewards /product and the Shopify
 * CDN and PENALISES /hero and /banner by 30 — which is exactly where a SaaS puts a
 * picture of its own product. So the "screenshot" category could be in the prompt
 * (it always was) and never once get a candidate worth spending it on.
 *
 * The scorer is not exported, so these tests drive it through classifyImages and
 * read the ORDER the images were handed to the model.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateTextWithFallback = vi.fn();
vi.mock("../../../core", () => ({
  generateTextWithFallback: (...args) => generateTextWithFallback(...args),
}));

const { classifyImages } = await import("../imageClassification");

/** The URLs, in the order the vision call actually received them. */
function orderSentToModel() {
  const [, opts] = generateTextWithFallback.mock.calls[0];
  return opts.messages[0].content
    .filter((part) => part.type === "image")
    .map((part) => part.image);
}

function systemSentToModel() {
  return generateTextWithFallback.mock.calls[0][1].system;
}

const SAAS = { business_name: "Blot", industry: "SaaS", description: "AI media buyer software" };
const SHOP = { business_name: "Alo", industry: "Apparel", description: "Yoga clothing" };

beforeEach(() => {
  generateTextWithFallback.mockReset();
  generateTextWithFallback.mockResolvedValue({ text: "[]" });
});

/** Skip the network HEAD pass by handing classifyImages pre-filtered objects. */
const prefiltered = (urls) => urls.map((url) => ({ url }));

describe("what reaches the vision call for a software business", () => {
  it("ranks the dashboard above the decorative gradient", async () => {
    const urls = [
      "https://x.com/img/gradient-blob.png",
      "https://x.com/img/dashboard.png",
    ];
    await classifyImages(urls, SAAS, prefiltered(urls));
    expect(orderSentToModel()[0]).toContain("dashboard");
  });

  it("stops burying the hero band, which is where a SaaS puts its product", async () => {
    // ⚠️ THE ORIGINAL BUG, EXACTLY: /hero cost 30 points against a baseline of 50,
    // so a product screenshot named hero-app.png sank below every unnamed asset.
    const urls = [
      "https://x.com/img/team-photo.jpg",
      "https://x.com/img/hero-app-screenshot.png",
    ];
    await classifyImages(urls, SAAS, prefiltered(urls));
    expect(orderSentToModel()[0]).toContain("hero-app-screenshot");
  });

  it("still sinks social embeds, which are junk for every business type", async () => {
    const urls = [
      "https://x.com/embed/instagram-reel.jpg",
      "https://x.com/img/interface.png",
    ];
    await classifyImages(urls, SAAS, prefiltered(urls));
    const order = orderSentToModel();
    expect(order[0]).toContain("interface");
    expect(order[1]).toContain("instagram");
  });

  it("leaves the physical-commerce ranking untouched for a shop", async () => {
    const urls = [
      "https://x.com/img/hero-banner.jpg",
      "https://cdn.shopify.com/s/files/leggings.jpg",
    ];
    await classifyImages(urls, SHOP, prefiltered(urls));
    expect(orderSentToModel()[0]).toContain("leggings");
  });
});

describe("what the model is told to look for", () => {
  it("tells a software business that its interface is the product shot", async () => {
    const urls = ["https://x.com/img/app.png"];
    await classifyImages(urls, SAAS, prefiltered(urls));
    const system = systemSentToModel();
    expect(system).toContain("THIS BUSINESS SELLS SOFTWARE");
    // Positive phrasing: it says what a product shot IS. Naming the rules it
    // overrides would summon the physical-goods framing it exists to replace.
    expect(system).toContain("interface IS the product shot");
  });

  it("says nothing about software to a clothing brand", async () => {
    const urls = ["https://x.com/img/leggings.jpg"];
    await classifyImages(urls, SHOP, prefiltered(urls));
    expect(systemSentToModel()).not.toContain("THIS BUSINESS SELLS SOFTWARE");
  });

  it("tells software that the work its product MADE is a product shot", async () => {
    // ⚠️ MEASURED LIVE 2026-09-09. A real software site's homepage carried forty pictures
    // of ads the product had generated for other businesses. The model read them as other
    // people's products and returned an empty array, so the business reached the ad path
    // with nothing. For a product whose proof is its output, that gallery IS the product.
    const urls = ["https://x.com/img/gallery-1.png"];
    await classifyImages(urls, SAAS, prefiltered(urls));
    const system = systemSentToModel();
    expect(system).toMatch(/A picture of what the product MAKES is a product shot too/);
    // The sample carrying another company's name is the exact case that was being thrown
    // away, so it is called out rather than left to inference.
    expect(system).toMatch(/counts even when it carries another company's name on it/);
  });

  it("tells software to be generous rather than return nothing", async () => {
    // The cost is asymmetric: an empty answer sends the business to the ad path with no
    // picture at all, and every interface in every ad then gets invented.
    const urls = ["https://x.com/img/app.png"];
    await classifyImages(urls, SAAS, prefiltered(urls));
    expect(systemSentToModel()).toMatch(/BE GENEROUS HERE/);
  });

  it("says none of that to a clothing brand", async () => {
    const urls = ["https://x.com/img/leggings.jpg"];
    await classifyImages(urls, SHOP, prefiltered(urls));
    expect(systemSentToModel()).not.toMatch(/BE GENEROUS HERE/);
    expect(systemSentToModel()).not.toMatch(/what the product MAKES/);
  });

  /**
   * ⚠️ THE TWO RULE SETS ARE MUTUALLY EXCLUSIVE, AND THAT IS THE WHOLE FIX.
   *
   * The software guidance was originally APPENDED to a CRITICAL RULES list that told
   * every business on earth to "look for ACTUAL PHYSICAL PRODUCTS" and to "be
   * conservative". A rule stated earlier and more specifically beats one appended after
   * it — the lesson this repo keeps relearning in the art-director registers — so the
   * physical rules won and a real SaaS site classified to an empty array twice, losing
   * every picture the business had. Substituting rather than concatenating means neither
   * block ever has to out-argue the other.
   */
  it("never sends a software business the physical-commerce rules", async () => {
    const urls = ["https://x.com/img/app.png"];
    await classifyImages(urls, SAAS, prefiltered(urls));
    const system = systemSentToModel();
    expect(system).not.toMatch(/ACTUAL PHYSICAL PRODUCTS/);
    expect(system).not.toMatch(/only mark as "product" if you can clearly see a product/);
  });

  it("still sends a shop the physical-commerce rules", async () => {
    const urls = ["https://x.com/img/leggings.jpg"];
    await classifyImages(urls, SHOP, prefiltered(urls));
    const system = systemSentToModel();
    expect(system).toMatch(/ACTUAL PHYSICAL PRODUCTS/);
    expect(system).toMatch(/Prioritize product shots/);
  });

  it("leaves no placeholder behind for either business type", async () => {
    for (const ctx of [SAAS, SHOP]) {
      generateTextWithFallback.mockClear();
      const urls = ["https://x.com/img/a.png"];
      await classifyImages(urls, ctx, prefiltered(urls));
      expect(systemSentToModel()).not.toContain("__WHAT_THIS_BUSINESS_SELLS__");
    }
  });

  it("gives both business types the rules that apply to everyone", async () => {
    // The people rule and the social-embed rule are not commerce-specific and must
    // survive the split, or a service business loses its practitioner photo.
    for (const ctx of [SAAS, SHOP]) {
      generateTextWithFallback.mockClear();
      const urls = ["https://x.com/img/a.png"];
      await classifyImages(urls, ctx, prefiltered(urls));
      expect(systemSentToModel()).toMatch(/"people" beats "hero" and "lifestyle"/);
      expect(systemSentToModel()).toMatch(/TikTok\/Instagram embeds/);
    }
  });

  it("keeps the screenshot category defined for everyone", async () => {
    // The category was never the missing piece — a candidate to spend it on was.
    const urls = ["https://x.com/img/leggings.jpg"];
    await classifyImages(urls, SHOP, prefiltered(urls));
    expect(systemSentToModel()).toContain('"screenshot"');
  });
});
