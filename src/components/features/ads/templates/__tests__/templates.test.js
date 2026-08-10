/**
 * Two invariants every ad template must hold, locked down because both were
 * violated in shipped code and neither fails loudly.
 *
 * 1. NO FABRICATED CLAIMS. Templates used to hardcode a "4.9" rating, five
 *    stars, "— Verified Customer", the handle "@customer_review", and the
 *    sentence "The old way doesn't work." into every render. Those are
 *    endorsements and claims nobody made, printed onto paid ads. That is a Meta
 *    policy violation and an FTC deceptive-endorsement problem, and it is
 *    invisible in code review because it looks like placeholder styling.
 *
 * 2. RENDERS WITHOUT A PRODUCT IMAGE. The productless case is the entire reason
 *    this surface exists, so "no photo" is the default path, not an edge case.
 *    Templates must not emit a fake product block to fill the hole.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TEMPLATES } from "../index";

const KEYS = Object.keys(TEMPLATES);

const BASE = {
  headline: "Cut onboarding from two weeks to one day",
  hookText: "Your team is drowning in setup calls",
  supportingText: "40% fewer support tickets",
  ctaText: "Book a demo",
  brandColors: { primary: "#0F62FE", secondary: "#FFFFFF", accent: "#0F62FE", background: "#FFFFFF", text: "#111111" },
  typography: { headingFamily: '"Montserrat", sans-serif', bodyFamily: '"Montserrat", sans-serif' },
  dimensions: { width: 1080, height: 1350 },
  productImageUrl: null,
  logoUrl: null,
};

const render = (key, props = {}) =>
  renderToStaticMarkup(TEMPLATES[key]({ ...BASE, ...props }));

describe("every template renders with no product image", () => {
  it.each(KEYS)("%s produces markup", (key) => {
    const html = render(key);
    expect(html.length).toBeGreaterThan(100);
    expect(html).toContain(BASE.headline.slice(0, 20));
  });

  it.each(KEYS)("%s renders no <img> when there is no image to show", (key) => {
    expect(render(key)).not.toContain("<img");
  });

  it.each(KEYS)("%s uses the product photo when there is one", (key) => {
    const html = render(key, { productImageUrl: "https://cdn.test/p.png" });
    expect(html).toContain("https://cdn.test/p.png");
  });
});

describe("no fabricated endorsements or claims", () => {
  const BANNED = [
    "Verified Customer",
    "customer_review",
    "The old way doesn't work",
    "★★★★★",
  ];

  it.each(KEYS)("%s invents no endorsement", (key) => {
    const html = render(key);
    for (const phrase of BANNED) {
      expect(html).not.toContain(phrase);
    }
  });

  it("renders no star rating unless a real one is supplied", () => {
    expect(render("social_proof_overlay")).not.toContain("★");
  });

  it("renders stars only when given a real rating", () => {
    const html = render("social_proof_overlay", { reviewRating: 5, reviewAuthor: "Dana R." });
    expect(html).toContain("★");
    expect(html).toContain("Dana R.");
  });

  it("renders no byline unless a real author is supplied", () => {
    expect(render("ugc_style")).not.toContain("@");
  });
});

describe("no AI-slop visuals", () => {
  it.each(KEYS)("%s uses no gradients", (key) => {
    const html = render(key);
    expect(html).not.toContain("linear-gradient");
    expect(html).not.toContain("radial-gradient");
  });

  it.each(KEYS)("%s never uses gradient-clipped text", (key) => {
    // Depends on -webkit-background-clip surviving the screenshot; when it does
    // not, the headline renders invisible rather than merely off-brand.
    expect(render(key)).not.toMatch(/text-fill-color/i);
  });

  it.each(KEYS)("%s carries the brand colour, not a default indigo", (key) => {
    const html = render(key);
    expect(html).not.toMatch(/6366f1|a855f7|818cf8/i);
  });
});
