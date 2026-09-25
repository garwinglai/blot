import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { publicLead, toPublicAudit, toPublicBrand, toPublicCompetitors } from "../leadStore";
import { scrapeGapsFrom } from "@/lib/brand/scrapeGaps";

/**
 * ⚠️ THIS FILE GUARDS THE SIGNUP WALL.
 *
 * The whole pre-signup offer is: Blot reads your page for an email address, and
 * you sign up to see the fixes. If the fixes reach the browser, the wall is a
 * picture of a wall — a blur in CSS with the real sentences underneath it, one
 * devtools panel away. So the findings are removed on the SERVER, and that is
 * what these tests are checking. A change that makes one of them fail is a
 * change that gives the product away.
 */

const audit = {
  status: "ok",
  page_type: "a free trial signup",
  verdict: "Fast, but it never says what it costs.",
  summary: "The page loads quickly and reads clearly.",
  speed: { lcp_seconds: 2.1 },
  third_party: ["klaviyo.com"],
  working: ["The headline names the buyer."],
  findings: [
    { severity: "critical", action: "Show the price", issue: "No price anywhere", fix: "Put $59 a month on the first screen" },
    { severity: "important", action: "Cut the form", issue: "Nine fields", fix: "Ask for email only" },
    { severity: "important", action: "Move the button", issue: "Below the fold", fix: "Lift it above the fold" },
    { severity: "minor", action: "Add alt text", issue: "Images unlabelled", fix: "Describe each image" },
  ],
};

describe("toPublicAudit — before signup", () => {
  const open = toPublicAudit(audit);

  it("sends NO findings", () => {
    expect(open.findings).toEqual([]);
  });

  it("leaks no part of a finding anywhere else in the payload", () => {
    // The real check: not "is the array empty" but "is the text gone". A future
    // field that quietly carried a fix sentence would pass the assertion above
    // and still hand over the product.
    const serialized = JSON.stringify(open);
    expect(serialized).not.toContain("Put $59 a month");
    expect(serialized).not.toContain("Nine fields");
    expect(serialized).not.toContain("Show the price");
  });

  it("still sends the read they were promised for their email", () => {
    expect(open.verdict).toBe(audit.verdict);
    expect(open.page_type).toBe(audit.page_type);
    expect(open.speed.lcp_seconds).toBe(2.1);
    expect(open.working).toEqual(audit.working);
    expect(open.third_party).toEqual(audit.third_party);
  });

  it("says how much is behind the wall, because a wall with no shape reads as a bluff", () => {
    expect(open.locked_findings).toBe(4);
    expect(open.locked_finding_counts).toEqual({ critical: 1, important: 2, minor: 1 });
  });

  it("survives an audit with no findings at all", () => {
    const empty = toPublicAudit({ ...audit, findings: undefined });
    expect(empty.findings).toEqual([]);
    expect(empty.locked_findings).toBe(0);
  });

  it("is null for a missing audit rather than an empty shell", () => {
    expect(toPublicAudit(null)).toBeNull();
  });
});

describe("toPublicAudit — after signup", () => {
  it("hands over everything once the row is claimed", () => {
    expect(toPublicAudit(audit, { claimed: true })).toEqual(audit);
  });
});

describe("publicLead", () => {
  const row = {
    token: "super-secret-token-value-nobody-should-see",
    ip_hash: "deadbeefdeadbeef",
    email: "owner@acme.com",
    website_url: "https://acme.com",
    stage: "done",
    identity: { name: "Acme" },
    brand: { analysis: { business_name: "Acme" } },
    audit,
    survey: { adsManagedBy: "agency" },
    transcript: [],
    industry: "Ecommerce",
    claimed_by: null,
    created_at: "2026-08-30T00:00:00.000Z",
  };

  it("never sends the token — the cookie already carries it", () => {
    // A copy in a JSON body is a copy in the page source, in a screenshot, and
    // in any log that records a response.
    expect(JSON.stringify(publicLead(row))).not.toContain(row.token);
  });

  it("never sends the ip hash", () => {
    expect(JSON.stringify(publicLead(row))).not.toContain(row.ip_hash);
  });

  it("redacts the audit for an unclaimed row", () => {
    expect(publicLead(row).audit.findings).toEqual([]);
    expect(publicLead(row).claimed).toBe(false);
  });

  it("unlocks the audit for a claimed row", () => {
    const claimed = publicLead({ ...row, claimed_by: "11111111-1111-1111-1111-111111111111" });
    expect(claimed.audit.findings).toHaveLength(4);
    expect(claimed.claimed).toBe(true);
  });

  it("is null for a missing row", () => {
    expect(publicLead(null)).toBeNull();
  });
});

/**
 * ⚠️ THE WRITABLE WHITELIST IS A SECURITY BOUNDARY, NOT TIDINESS.
 *
 * PATCH /api/onboarding/lead is public and its body is untrusted. The columns it
 * refuses to write are what stop a stranger holding a cookie from declaring a
 * lead already claimed — which would lock the real visitor out of the analysis
 * they just watched Blot produce — or from re-pointing a row at another account.
 */
describe("what a public request may write", () => {
  // Read as source rather than imported: WRITABLE is deliberately NOT exported,
  // because nothing outside leadStore has any business consulting it, and
  // exporting a constant purely so a test can see it widens the very surface the
  // constant exists to narrow.
  const writable = () => {
    const source = readFileSync(new URL("../leadStore.js", import.meta.url), "utf8");
    const block = source.match(/const WRITABLE = new Set\(\[([\s\S]*?)\]\)/)[1];
    return [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };

  it("never lets a body claim the row", () => {
    expect(writable()).not.toContain("claimed_by");
    expect(writable()).not.toContain("claimed_at");
  });

  it("never lets a body rewrite the credential or the rate-limit bucket", () => {
    expect(writable()).not.toContain("token");
    expect(writable()).not.toContain("ip_hash");
    expect(writable()).not.toContain("id");
  });

  it("still allows the fields the flow actually edits", () => {
    // A whitelist that drifts closed is its own bug: the survey silently stops
    // saving and the conversation resets on every reload.
    for (const field of ["email", "website_url", "stage", "survey", "transcript", "industry"]) {
      expect(writable(), field).toContain(field);
    }
  });
});

/**
 * ⚠️ THE SAME WALL, ON THE COMPETITOR RESEARCH.
 *
 * The ads themselves are public Ad Library entries and are meant to be seen —
 * showing them is what proves Blot went and looked. What Blot WROTE about them,
 * the patterns across the ads that survived longest and what this business
 * should do about each, is the work the signup buys. If those sentences reach
 * the browser the tab gives itself away, in exactly the way the page findings
 * would.
 */
const competitors = {
  keyword: "pet cooling mat",
  keywords: ["pet cooling mat", "washable pet pad"],
  brands: [
    { page_id: "1", page_name: "Furbo", ad_count: 7, ads: [{ id: "a1", ad_creative_bodies: ["Keep them cool"] }] },
    { page_id: "2", page_name: "CoolPaw", ad_count: 4, ads: [{ id: "a2", ad_creative_bodies: ["Summer ready"] }] },
  ],
  snapshot: [
    { metric: "12", label: "Furbo active ads", read: "Highest creative volume of the three" },
    { metric: null, label: "CoolPaw has gone quiet", read: "No new creative in the window" },
  ],
  winners: [
    { pattern: "Every long runner opens on the pet, not the product", why: "The buyer identifies with the animal first", applies_to: "Lead with a dog on the mat, not the mat" },
    { pattern: "Price is never in the creative", why: "It moves the objection to the landing page", applies_to: "Keep the price off the image" },
  ],
};

describe("the competitor wall", () => {
  it("sends the ads, because they are public either way", () => {
    const out = toPublicCompetitors(competitors, { claimed: false });
    expect(out.brands).toHaveLength(2);
    expect(out.brands[0].page_name).toBe("Furbo");
    expect(out.keyword).toBe("pet cooling mat");
    // The terms travel too: a reader who thinks the competitors look wrong can
    // see what was actually searched, which is the first thing to check.
    expect(out.keywords).toEqual(["pet cooling mat", "washable pet pad"]);
  });

  it("never sends a single word Blot wrote about them", () => {
    const serialized = JSON.stringify(toPublicCompetitors(competitors, { claimed: false }));
    for (const w of competitors.winners) {
      expect(serialized, w.pattern).not.toContain(w.pattern);
      expect(serialized, w.why).not.toContain(w.why);
      expect(serialized, w.applies_to).not.toContain(w.applies_to);
    }
  });

  /**
   * ⚠️ THE SNAPSHOT IS THE ONE OPINION GIVEN AWAY, AND IT HAS TO STAY THAT WAY.
   * It is the only demonstration on the page that Blot has judgment rather than
   * an API key. Walling it would leave a stranger looking at a scraped ad grid
   * behind a signup form, which is not an argument for signing up. The line is
   * observation (free) versus instruction (walled), and moving a field across it
   * is a product decision rather than a refactor.
   */
  it("sends the snapshot, which is the free half of the read", () => {
    const out = toPublicCompetitors(competitors, { claimed: false });
    expect(out.snapshot).toHaveLength(2);
    expect(out.snapshot[0].read).toBe("Highest creative volume of the three");
  });

  it("says how many there are, so the wall is not a bluff", () => {
    expect(toPublicCompetitors(competitors, { claimed: false }).locked_winners).toBe(2);
  });

  it("hands everything over once the lead is claimed", () => {
    expect(toPublicCompetitors(competitors, { claimed: true }).winners).toHaveLength(2);
  });

  it("goes through publicLead too, not just when called directly", () => {
    const serialized = JSON.stringify(publicLead({ competitors, claimed_by: null }));
    expect(serialized).not.toContain("Every long runner opens on the pet");
    expect(serialized).toContain("Furbo");
  });

  it("is null rather than a broken shape when there is no research", () => {
    expect(toPublicCompetitors(null)).toBeNull();
    expect(publicLead({ claimed_by: null }).competitors).toBeNull();
  });
});

/**
 * ⚠️ A SECOND DOOR OUT, OPENED WHEN /start STARTED READING THE COOKIE ITSELF.
 *
 * The page is a server component now, so it can hand the lead straight into the
 * first HTML — which is what removed the loading spinner. It also means the lead
 * is serialized into a page anyone can View Source on. Passing `getLead`'s raw
 * row would print an unclaimed audit's findings into that source and walk
 * straight through the wall, with nothing failing and nothing visible on screen.
 *
 * Structural, because the leak has no wrong output to assert on: the page looks
 * identical either way. What differs is one function call.
 */
describe("the /start page source", () => {
  const page = readFileSync(
    new URL("../../../app/start/page.jsx", import.meta.url),
    "utf8",
  );

  it("redacts through publicLead before handing the lead to the client", () => {
    expect(page).toContain("publicLead(row)");
    // ⚠️ THE ASSERTION IS ON WHAT REACHES THE COMPONENT, not on the local's
    // initializer. A first version matched /initialLead\s*=\s*row/ and failed on
    // the correct code, because `const initialLead = row && ...` contains that
    // text — the guard has to look at the prop, which is the thing serialized.
    expect(page).not.toMatch(/initialLead=\{\s*row\s*\}/);
    expect(page).not.toMatch(/initialLead=\{\s*await getLead/);
  });

  it("refuses a claimed lead, so a shared browser cannot resume someone else", () => {
    expect(page).toContain("!row.claimed_by");
  });
});


/**
 * ⚠️ THE THIRD WALL: WHAT BLOT CONCLUDED ABOUT THE BUYER.
 *
 * The rest of the brand kit is observation — the name, the description, the
 * colours, the voice, the audience sentence are all restatements of what the
 * site already says, and showing them is what proves the crawl happened.
 * Nothing on a homepage lists what its buyers struggle with, so `pain_points`
 * and `use_cases` are Blot's own conclusions, and they are the feedstock every
 * ad angle is later built from. If they reach the browser, the brand tab gives
 * away the part worth signing up for.
 */
const brand = {
  analysis: { business_name: "NomoHaus", industry: "Pets & Animals", colors: ["#400C0C"] },
  feedstock: {
    positioning_notes: "Design-led pet goods",
    pain_points: ["Pet beds are ugly and ruin a living room", "Cooling mats look medical"],
    use_cases: ["Summer heat in a flat with no aircon"],
  },
};

describe("the buyer wall", () => {
  it("sends everything the site already said", () => {
    const out = toPublicBrand(brand, { claimed: false });
    expect(out.analysis.business_name).toBe("NomoHaus");
    expect(out.feedstock.positioning_notes).toBe("Design-led pet goods");
  });

  it("never sends a pain point or a use case", () => {
    const serialized = JSON.stringify(toPublicBrand(brand, { claimed: false }));
    for (const line of [...brand.feedstock.pain_points, ...brand.feedstock.use_cases]) {
      expect(serialized, line).not.toContain(line);
    }
  });

  it("says how many there are, so the lock is not a bluff", () => {
    const out = toPublicBrand(brand, { claimed: false });
    expect(out.feedstock.locked_pain_points).toBe(2);
    expect(out.feedstock.locked_use_cases).toBe(1);
  });

  it("hands them over once the lead is claimed", () => {
    expect(toPublicBrand(brand, { claimed: true }).feedstock.pain_points).toHaveLength(2);
  });

  it("goes through publicLead too, not just when called directly", () => {
    const serialized = JSON.stringify(publicLead({ brand, claimed_by: null }));
    expect(serialized).not.toContain("Pet beds are ugly");
    expect(serialized).toContain("NomoHaus");
  });

  it("leaves a brand with nothing to lock exactly as it was", () => {
    const bare = { analysis: { business_name: "X" } };
    expect(toPublicBrand(bare, { claimed: false })).toBe(bare);
  });
});

/**
 * ⚠️ THE WALL MUST NOT MAKE BLOT LOOK INCOMPETENT.
 *
 * A stripped field arrives as an empty array, and every consumer that asks "is
 * this empty?" concludes Blot found nothing. ScrapeGapsBanner did exactly that
 * and printed "We couldn't pull these from your site: pain points, use cases"
 * directly above a lock reading "PAIN POINTS 6 · USE CASES 7". Two claims, one
 * screen, flatly contradicting each other — and the wrong one is the one that
 * says the product failed.
 *
 * Structural, because the contradiction is between a server function and a
 * client heuristic that never meet in a test: both were individually correct.
 */
describe("a withheld field is not a missing one", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

  it("marks what it withheld, so consumers can tell the two apart", () => {
    const hook = read("../../../hooks/onboarding/useLeadBrandKit.js");
    expect(hook).toContain("withheld");
    expect(hook).toContain("locked_pain_points");
    expect(hook).toContain("locked_use_cases");
  });

  it("stops the gaps reading claiming a gap it never looked for", () => {
    const stripped = { business: {}, pain_points: [], use_cases: [] };
    const gaps = scrapeGapsFrom(stripped, { withheld: ["painPoints", "useCases"] });
    expect(gaps).not.toContain("pain_points");
    expect(gaps).not.toContain("use_cases");
  });

  it("still calls an empty field missing on the signed-in tab, where it is", () => {
    // ⚠️ `withheld` is empty there, and nothing strips those columns, so an
    // empty array really does mean the crawl found nothing.
    const gaps = scrapeGapsFrom({ business: {}, pain_points: [], use_cases: [] });
    expect(gaps).toContain("pain_points");
    expect(gaps).toContain("use_cases");
  });

  it("hands the withheld list to the reading, or the two never meet", () => {
    const hook = read("../../../hooks/onboarding/useLeadBrandKit.js");
    // ⚠️ Matched across lines: the options object also carries
    // `derivationFailed` now, so the call no longer fits on one.
    expect(hook).toMatch(/scrapeGapsFrom\([\s\S]*?\bwithheld\b[\s\S]*?\)/);
  });
});
