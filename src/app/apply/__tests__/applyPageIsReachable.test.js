import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { APPLY, APPLY_PATH, APPLY_IS_LIVE, ARR_BRACKETS, ARR_VALUES, arrLabel } from "@/content/apply";
import { validName, validEmail, validPhone, readAttribution } from "@/lib/giveaway/applicationFields";

const read = (p) => readFileSync(join(process.cwd(), p), "utf8");

const middleware = read("src/middleware.js");
const route = read("src/app/api/giveaway/apply/route.js");
const form = read("src/components/features/apply/ApplyPage/ApplyForm.jsx");
const footer = read("src/components/features/landing/Footer/Footer.jsx");
const sitemap = read("src/app/sitemap.js");
const page = read("src/app/apply/page.jsx");
const migration = read("supabase/migrations/20260904_create_giveaway_applications.sql");

/**
 * ⚠️ THE FIRST TEST IS THE ONLY ONE THAT CATCHES A SILENT, TOTAL FAILURE.
 * middleware.js ends in a catch-all that redirects unknown routes to "/", so a
 * page missing from `publicRoutes` does not 404 — it 302s every visitor to the
 * landing page. Paid traffic included. The page renders perfectly in isolation,
 * every test of its components passes, and the route is simply gone. Source-text
 * assertion because there is no wrong output to catch.
 */
describe("/apply is reachable at all", () => {
  it("is registered as a public route in middleware", () => {
    expect(middleware).toContain('"/apply"');
    const publicList = middleware.match(/const publicRoutes = \[[^\]]+\]/)?.[0] || "";
    expect(publicList).toContain('"/apply"');
  });

  it("keeps a canonical path everything else reads", () => {
    expect(APPLY_PATH).toBe("/apply");
  });
});

/**
 * ⚠️ ONE FLAG HAS TO CONTROL ALL THREE, because "hidden" that leaks through any
 * one of them is not hidden. The footer is the link in, the sitemap is an ACTIVE
 * submission to Google, and noindex is the only lock that still works once
 * someone shares the URL. Hiding the footer alone would have left an unlaunched
 * page indexed and served in search — unlaunched everywhere except the one place
 * that counts.
 *
 * These assertions are written to hold in BOTH states, so flipping APPLY_IS_LIVE
 * to launch does not require editing this file.
 */
describe("the launch switch covers every route to the page", () => {
  it("gates all three surfaces on the same flag", () => {
    expect(footer).toContain("APPLY_IS_LIVE");
    expect(sitemap).toContain("APPLY_IS_LIVE");
    expect(page).toContain("APPLY_IS_LIVE");
  });

  it("hides the footer link and the sitemap entry while unlaunched", () => {
    // The link and the entry are conditional, never unconditional.
    expect(footer).toMatch(/APPLY_IS_LIVE\s*&&/);
    expect(sitemap).toMatch(/APPLY_IS_LIVE\s*\?/);
  });

  it("adds noindex while unlaunched and drops it when live", () => {
    expect(page).toContain("robots: APPLY_IS_LIVE ? undefined : { index: false, follow: false }");
  });

  /**
   * The switch is off right now on the owner's instruction (2026-09-05, "I don't
   * want to launch it yet"). ⚠️ When this test fails because the flag went true,
   * that is the launch — confirm the UNCONFIRMED terms in content/apply.js are
   * settled first, then update this expectation.
   */
  it("is currently OFF", () => {
    expect(APPLY_IS_LIVE).toBe(false);
  });

  // Discovery is gated; access deliberately is not. The URL still has to work so
  // it can be sent to someone for review.
  it("leaves the route itself reachable", () => {
    const publicList = middleware.match(/const publicRoutes = \[[^\]]+\]/)?.[0] || "";
    expect(publicList).toContain('"/apply"');
  });
});

/**
 * ⚠️ THE FORM AND THE API MUST APPLY THE SAME RULES, imported rather than
 * rewritten. If the browser is stricter, a real applicant is told their working
 * phone number is invalid. If it is looser, they get a failure instead of a
 * message next to the field. Both halves import from applicationFields, and this
 * asserts neither has quietly grown a local copy.
 */
describe("the form and the API agree on what a valid field is", () => {
  it("both import the shared validators", () => {
    for (const src of [route, form]) {
      expect(src).toContain("@/lib/giveaway/applicationFields");
      expect(src).toMatch(/validName/);
      expect(src).toMatch(/validEmail/);
      expect(src).toMatch(/validPhone/);
    }
  });

  it("neither redefines a validator locally", () => {
    for (const src of [route, form]) {
      expect(src).not.toMatch(/const validEmail\s*=/);
      expect(src).not.toMatch(/const validPhone\s*=/);
      expect(src).not.toMatch(/const validName\s*=/);
    }
  });
});

describe("field rules", () => {
  it("accepts the ways a real person writes a US phone number", () => {
    for (const ok of ["4155550123", "(415) 555-0123", "415-555-0123", "+1 415 555 0123", "415.555.0123 x22"]) {
      expect(validPhone(ok), ok).toBe(true);
    }
  });

  it("rejects a number that could not be dialled", () => {
    for (const bad of ["555-0123", "", "abcdefghij", "1".repeat(16)]) {
      expect(validPhone(bad), bad).toBe(false);
    }
  });

  it("takes plus-tagged and new-TLD addresses", () => {
    expect(validEmail("sam+giveaway@acme.co.uk")).toBe(true);
    expect(validEmail("owner@brand.store")).toBe(true);
    expect(validEmail("not-an-address")).toBe(false);
  });

  // A link in a name field is what an unsophisticated spam script puts there.
  it("refuses a URL in a name field", () => {
    expect(validName("Sam")).toBe(true);
    expect(validName("https://spam.example")).toBe(false);
    expect(validName("   ")).toBe(false);
  });
});

/**
 * ⚠️ THE ATTRIBUTION IS AN ALLOWLIST BECAUSE IT LANDS IN A JSONB COLUMN. A public
 * form that can write arbitrary JSON into our database is a public form that can
 * fill the disk, so the browser clamps on the way out and the route clamps again
 * on the way in.
 */
describe("attribution is clamped, not trusted", () => {
  it("keeps only the known keys", () => {
    const out = readAttribution("utm_source=ig&utm_campaign=giveaway&evil=payload&fbclid=abc");
    expect(out).toEqual({ utm_source: "ig", utm_campaign: "giveaway", fbclid: "abc" });
  });

  it("caps a single value's length", () => {
    expect(readAttribution(`utm_term=${"x".repeat(500)}`).utm_term).toHaveLength(200);
  });

  it("survives a malformed query string without throwing", () => {
    expect(() => readAttribution("%%%")).not.toThrow();
  });

  it("is re-applied server side rather than stored as handed over", () => {
    expect(route).toContain("cleanSource");
    expect(route).toContain("ATTRIBUTION_KEYS");
  });
});

/**
 * ⚠️ THE BRACKET KEYS ARE WRITTEN TO THE DATABASE. Renaming one orphans every row
 * already stored under the old key, and there is no migration that would fix it
 * because the old value is only meaningful next to the label it used to have.
 */
describe("revenue brackets", () => {
  it("keeps the stored keys stable", () => {
    expect(ARR_VALUES).toEqual([
      "under_100k", "100k_500k", "500k_1m", "1m_3m", "3m_10m", "over_10m",
    ]);
  });

  it("derives the allowlist from the brackets, so the two cannot drift", () => {
    expect(ARR_VALUES).toEqual(ARR_BRACKETS.map((b) => b.value));
  });

  it("is the same allowlist the route validates against", () => {
    expect(route).toContain("ARR_VALUES.includes(currentArr)");
  });

  it("turns a stored key back into something readable in the notification email", () => {
    expect(arrLabel("1m_3m")).toBe("$1M to $3M");
    expect(arrLabel("gone")).toBe("gone");
  });
});

/**
 * ⚠️ THE CONSENT IS THE PRODUCT. The case-study permission is half of what we are
 * paid in for this offer, and "the page said so" is not a record that a specific
 * person agreed. It is checked in the form, refused in the route, and CHECKed in
 * the database, and all three have to stay.
 */
describe("the eligibility gates and the case-study consent", () => {
  it("are refused by the route when any box is unticked", () => {
    expect(route).toContain("!body.isUsBased || !body.isProductBusiness || !body.consentsCaseStudy");
  });

  it("cannot be stored false", () => {
    for (const col of ["is_us_based", "is_product_business", "consents_case_study"]) {
      expect(migration).toMatch(new RegExp(`${col}\\s+BOOLEAN NOT NULL DEFAULT FALSE CHECK \\(${col}\\)`));
    }
  });

  it("are three separate claims, not one blanket agreement", () => {
    expect(Object.keys(APPLY.form.confirms)).toEqual(["us", "product", "caseStudy"]);
  });
});

/**
 * ⚠️ A LOST APPLICATION IS THE EXPENSIVE FAILURE, not a duplicate one. The email
 * is sent whether or not the row landed, so an unapplied migration costs a
 * database row and never the applicant. Only losing BOTH is an error.
 */
describe("an application is never lost to a database failure", () => {
  it("mails the team even when the insert failed", () => {
    expect(route).toContain("saved: saved.ok");
  });

  it("only errors when the row and the email both failed", () => {
    expect(route).toContain("if (!saved.ok && !mailed.success)");
  });

  it("treats a duplicate as a success rather than telling the applicant off", () => {
    expect(route).toContain('saved.reason === "duplicate"');
    expect(route).toContain("{ ok: true, duplicate: true }");
  });
});

/**
 * The FAQ is emitted as FAQPage JSON-LD. Structured data that does not match the
 * visible page is a manual-action risk, so both read the same constant — and an
 * answer has to actually be an answer for the markup to be worth having.
 */
describe("the FAQ is fit to be structured data", () => {
  it("has a question and a real answer in every entry", () => {
    expect(APPLY.faq.items.length).toBeGreaterThanOrEqual(5);
    for (const item of APPLY.faq.items) {
      expect(item.q.trim().length).toBeGreaterThan(0);
      expect(item.a.trim().length).toBeGreaterThan(40);
    }
  });

  // A rich result shows the answer with no page around it, so a pointer is useless there.
  it("has no answer that refers to the page it came from", () => {
    for (const item of APPLY.faq.items) {
      expect(item.a.toLowerCase()).not.toMatch(/\bsee above\b|\bbelow\b|\bthis page\b/);
    }
  });
});
