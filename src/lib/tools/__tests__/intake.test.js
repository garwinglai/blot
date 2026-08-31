import { describe, it, expect } from "vitest";
import { OBJECTIVE_PROFILES } from "@/services/analysis/onDemand/objectiveProfiles";
import {
  OBJECTIVE_OPTIONS,
  TOOL_BY_KEY,
  TOOL_BY_SLUG,
  TOOL_CATALOG,
  validEmail,
  validateWebsite,
} from "../intake";
import { TOOLS } from "../freeToolStore";

describe("objective options", () => {
  /**
   * ⚠️ THE WHOLE REASON THIS TEST EXISTS. OBJECTIVE_OPTIONS is duplicated rather
   * than imported from objectiveProfiles, because intake.js has to be importable
   * from a client component and that module reaches into the Meta result-event
   * tables. A key that drifts would grade a campaign against a profile that does
   * not exist, so the drift fails here instead.
   */
  it("only names objectives the analyzer actually has a profile for", () => {
    for (const option of OBJECTIVE_OPTIONS) {
      expect(OBJECTIVE_PROFILES[option.value], `no profile for "${option.value}"`).toBeTruthy();
    }
  });

  it("covers every profile, so no objective is unreachable from the form", () => {
    expect(OBJECTIVE_OPTIONS.map((o) => o.value).sort()).toEqual(Object.keys(OBJECTIVE_PROFILES).sort());
  });

  it("gives every option words a business owner would use", () => {
    for (const option of OBJECTIVE_OPTIONS) {
      expect(option.label).toBeTruthy();
      expect(option.hint).toBeTruthy();
    }
  });
});

describe("tool catalog", () => {
  it("matches the tool keys the store will accept", () => {
    // A slug the store rejects is a page that 404s on submit.
    expect(TOOL_CATALOG.map((t) => t.key).sort()).toEqual([...TOOLS].sort());
  });

  it("indexes cleanly by key and by slug", () => {
    for (const tool of TOOL_CATALOG) {
      expect(TOOL_BY_KEY[tool.key]).toBe(tool);
      expect(TOOL_BY_SLUG[tool.slug]).toBe(tool);
    }
  });
});

describe("validEmail", () => {
  it("accepts the addresses people actually have", () => {
    // Permissive on purpose: a strict pattern refuses real leads.
    for (const email of [
      "sam@acme.com",
      "sam+meta-ads@acme.co.uk",
      "s@a.io",
      "first.last@sub.domain.marketing",
    ]) {
      expect(validEmail(email), email).toBe(true);
    }
  });

  it("rejects what is plainly not an address", () => {
    for (const email of ["", "sam", "sam@", "@acme.com", "sam @acme.com", null, undefined, 42]) {
      expect(validEmail(email), String(email)).toBe(false);
    }
  });

  it("rejects an address longer than the RFC allows", () => {
    expect(validEmail(`${"a".repeat(320)}@acme.com`)).toBe(false);
  });
});

describe("validateWebsite", () => {
  it("accepts a bare domain by adding the scheme", () => {
    // The single most common way people type a website.
    expect(validateWebsite("acme.com").url).toBe("https://acme.com");
    expect(validateWebsite("  acme.com  ").url).toBe("https://acme.com");
  });

  it("keeps a full URL, path and all", () => {
    expect(validateWebsite("https://acme.com/products/thing?variant=2").url).toBe(
      "https://acme.com/products/thing?variant=2",
    );
  });

  it("explains an empty field rather than failing silently", () => {
    expect(validateWebsite("").error).toBeTruthy();
    expect(validateWebsite("   ").error).toBeTruthy();
  });

  it("refuses something that is not a web address", () => {
    expect(validateWebsite("not a website").error).toBeTruthy();
    expect(validateWebsite("mailto:sam@acme.com").error).toBeTruthy();
  });

  /**
   * ⚠️ THE ONE THAT MATTERS MOST. This URL is handed to a server-side fetcher on
   * a public, unauthenticated endpoint. Without this, anyone could point our
   * infrastructure at an internal address and read the response back out of the
   * analysis.
   */
  it("blocks internal and loopback addresses", () => {
    for (const url of [
      "http://localhost:3000",
      "http://127.0.0.1",
      "http://10.0.0.5/admin",
      "http://192.168.1.1",
      "http://169.254.169.254/latest/meta-data",
      "http://something.internal",
      "http://box.local",
    ]) {
      expect(validateWebsite(url).error, url).toBeTruthy();
      expect(validateWebsite(url).url, url).toBeUndefined();
    }
  });
});
