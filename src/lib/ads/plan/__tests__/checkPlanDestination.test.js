/**
 * The pre-launch destination check: Blot opens the page the ads will point at BEFORE the owner
 * approves. Load-bearing behaviors: (a) it never blocks or throws, (b) it stays quiet on a
 * healthy page, and (c) it always RECORDS what happened. (c) is why the Review step can say
 * "checked, all good" — a clean page produces zero notes, so the record is its only trace.
 *
 * ⚠️ THE READER MOVED OUT. This file used to own a text-first read with its own schema, rubric and
 * escalation-to-vision. That engine is gone: the check now runs the SAME analysis the Landing Page
 * panel runs (auditLandingPage, through pageAuditStore) and stores it as a row the owner can open.
 * So the escalation tests are gone with it — the read always looks at the page now, which satisfies
 * the rule they existed to enforce (never state a fatal absence you have not gone and looked at)
 * by construction rather than by machinery.
 *
 * What is tested here is what is still THIS file's job: which URL, whether there is a page at all,
 * reuse, and how a read becomes the notes and the record the rest of the product reads.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolveMock = vi.fn();
const businessMock = vi.fn();

vi.mock("@/services/analysis/onDemand/pageAuditStore", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    resolvePageAudit: (...a) => resolveMock(...a),
    loadAuditBusiness: (...a) => businessMock(...a),
  };
});

const { checkPlanDestination, keepForLaunch } = await import("../checkPlanDestination");

// product_focus is the canonical product object every plan surface reads (see planAccessors).
const planWith = (landing_url) => ({
  product_focus: { name: "Glow Serum", description: "Vitamin C serum", price_cents: 4800, landing_url },
});

const ROW_ID = "11111111-2222-3333-4444-555555555555";

/** What resolvePageAudit hands back on a normal, stored read. `row: null` = the insert failed. */
const audited = (audit = {}, opts = {}) => ({
  audit: {
    status: "ok",
    url: "https://shop.com/serum",
    verdict: "ready",
    summary: "Reads well.",
    findings: [],
    working: [],
    ...audit,
  },
  row: "row" in opts ? opts.row : { id: ROW_ID, created_at: "2026-08-20T10:00:00Z" },
  reused: opts.reused ?? false,
  unchanged: opts.unchanged ?? null,
  changedSince: opts.changedSince ?? false,
});

const finding = (over = {}) => ({
  severity: "important",
  issue: "The price is below the fold",
  fix: "Move the $48 price above the buy button",
  action: "Show the price before they scroll",
  effort: "quick",
  viewport: "mobile",
  section: 2,
  ...over,
});

const run = (over = {}) =>
  checkPlanDestination({
    planData: planWith("https://shop.com/serum"),
    businessUrl: "https://shop.com",
    usesWebsiteDestination: true,
    objective: "SALES",
    supabase: {},
    userId: "user-1",
    ...over,
  });

beforeEach(() => {
  resolveMock.mockReset();
  businessMock.mockReset();
  businessMock.mockResolvedValue(null);
  resolveMock.mockResolvedValue(audited());
});

describe("when the check should not run at all", () => {
  it("skips native lead forms — no page, and no record, so the Review step shows no row", async () => {
    const { notes, check } = await run({ usesWebsiteDestination: false });
    expect(notes).toEqual([]);
    expect(check).toBeNull();
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it("skips when there is no URL anywhere (deriveClampNotes already warns about that)", async () => {
    const { notes, check } = await run({ planData: planWith(null), businessUrl: null });
    expect(notes).toEqual([]);
    expect(check).toBeNull();
    expect(resolveMock).not.toHaveBeenCalled();
  });
});

describe("a healthy page raises nothing but still leaves a record", () => {
  it("emits no notes and records status 'clean' with the URL it read", async () => {
    const { notes, check } = await run();
    expect(notes).toEqual([]);
    expect(check.status).toBe("clean");
    expect(check.url).toBe("https://shop.com/serum");
    expect(check.findings).toEqual([]);
  });

  it("falls back to the business homepage when the plan has no landing URL of its own", async () => {
    const { check } = await run({ planData: planWith(null) });
    expect(check.url).toBe("https://shop.com");
    expect(resolveMock.mock.calls[0][0].url).toBe("https://shop.com");
  });

  it("normalizes a bare domain rather than rejecting it", async () => {
    const { check } = await run({ planData: planWith("shop.com/serum") });
    expect(check.url).toBe("https://shop.com/serum");
    expect(check.status).toBe("clean");
  });
});

/**
 * The whole reason the pill exists. A read that is never stored is a read the owner cannot open,
 * and the id is how every downstream surface finds it — runBlot stamps it on the message and the
 * conversation, and the pill opens the panel with it.
 */
describe("the stored analysis is what the owner can open afterwards", () => {
  it("carries the audit row's id onto the record", async () => {
    const { check } = await run();
    expect(check.audit_id).toBe(ROW_ID);
    expect(check.analyzed_at).toBe("2026-08-20T10:00:00Z");
    expect(check.reused).toBe(false);
  });

  it("still returns a usable check when the read could not be stored — there is just nothing to open", async () => {
    resolveMock.mockResolvedValue(audited({ findings: [finding({ severity: "critical" })] }, { row: null }));
    const { notes, check } = await run();
    expect(check.audit_id).toBeNull();
    expect(check.status).toBe("issues");
    expect(notes).toHaveLength(1);
  });

  it("passes the caller's session down, so the page's pictures land in the owner's own folder", async () => {
    await run();
    const args = resolveMock.mock.calls[0][0];
    expect(args.supabase).toBeTruthy();
    expect(args.userId).toBe("user-1");
  });
});

describe("reuse — a page read last week is not read again", () => {
  it("records that it reused, and how old the read was", async () => {
    resolveMock.mockResolvedValue(
      audited({}, { reused: true, row: { id: ROW_ID, created_at: "2026-08-01T00:00:00Z" } }),
    );
    const { check } = await run();
    expect(check.reused).toBe(true);
    expect(check.analyzed_at).toBe("2026-08-01T00:00:00Z");
  });

  // The build is not the surface that decides to force a re-read: the owner is, and they do it by
  // saying so in chat. Anything else would make every build pay for a page nobody changed.
  it("asks for reuse rather than forcing a fresh read", async () => {
    await run();
    expect(resolveMock.mock.calls[0][0].reuse).not.toBe(false);
  });

  // ⚠️ NOTHING VERIFIES FRESHNESS. A content-hash probe was built here and removed the same hour —
  // two identical scrapes of an unchanged page hash differently (third-party embeds load
  // intermittently). The fields stay in the shape so callers branch consistently, but a reuse must
  // never record a freshness it did not establish.
  it("records no freshness claim on a reuse, because none is checked", async () => {
    resolveMock.mockResolvedValue(audited({}, { reused: true }));
    const { check } = await run();
    expect(check.reused).toBe(true);
    expect(check.unchanged).toBeNull();
    expect(check.changed_since).toBe(false);
  });
});

describe("the page cannot be opened", () => {
  it("warns without claiming the page is broken (it may just block bots)", async () => {
    resolveMock.mockResolvedValue({ audit: { status: "unreachable" }, row: null, reused: false });
    const { notes, check } = await run();
    expect(check.status).toBe("unreachable");
    expect(notes[0].severity).toBe("warn");
    expect(notes[0].detail).toMatch(/blocks automated visits/i);
  });

  it("warns when the destination is not a web page at all", async () => {
    const { notes, check } = await run({ planData: planWith("myapp://deeplink") });
    expect(check.status).toBe("not_a_web_page");
    expect(notes[0].key).toBe("plan_destination_not_a_web_page");
    // Never opened, so never paid for.
    expect(resolveMock).not.toHaveBeenCalled();
  });

  describe("the address does not exist", () => {
    it("calls a dead destination critical — every click would land on a 404", async () => {
      resolveMock.mockResolvedValue({ audit: { status: "dead" }, row: { id: ROW_ID }, reused: false });
      const { notes, check } = await run();
      expect(check.status).toBe("dead");
      expect(notes[0].severity).toBe("critical");
      expect(notes[0].key).toBe("plan_destination_dead");
    });

    it("tells the owner plainly, rather than hedging like the may-be-blocked cases", async () => {
      resolveMock.mockResolvedValue({ audit: { status: "dead" }, row: null, reused: false });
      const { notes } = await run();
      expect(notes[0].detail).toMatch(/page not found/i);
      expect(notes[0].detail).not.toMatch(/blocks automated visits/i);
    });
  });
});

describe("the read becomes notes and a record", () => {
  it("turns findings into notes AND into the record the Review step renders", async () => {
    resolveMock.mockResolvedValue(
      audited({
        findings: [
          finding({ severity: "critical", issue: "The page sells a moisturizer, not the serum", fix: "Point the ads at the serum page" }),
          finding({ severity: "minor", issue: "No returns policy anywhere", fix: "Add a returns line under the buy button" }),
        ],
      }),
    );
    const { notes, check } = await run();

    expect(check.status).toBe("issues");
    expect(check.findings).toEqual([
      { severity: "critical", issue: "The page sells a moisturizer, not the serum", fix: "Point the ads at the serum page" },
      { severity: "warn", issue: "No returns policy anywhere", fix: "Add a returns line under the buy button" },
    ]);
    expect(notes).toHaveLength(2);
    expect(notes[0].severity).toBe("critical");
    expect(notes[0].title).toBe("The page sells a moisturizer, not the serum");
    expect(notes[0].detail).toMatch(/Checked https:\/\/shop\.com\/serum before launch/);
  });

  // The audit's three tiers collapse to the two this surface has ever had. Only "cannot work at
  // all" is allowed to interrupt a launch as critical; 'important' and 'minor' both mean "worth
  // your time, not worth stopping for", which is exactly what 'warn' says here.
  it("maps the audit's severities onto the launch's two", async () => {
    resolveMock.mockResolvedValue(
      audited({ findings: [finding({ severity: "important" }), finding({ severity: "minor" })] }),
    );
    const { check } = await run();
    expect(check.findings.map((f) => f.severity)).toEqual(["warn", "warn"]);
  });

  // The record is read by LaunchAdvisories, which has no viewer to scroll and no page to draw on.
  // Shipping coordinates it cannot use would be dead weight on every plan row; they live on the
  // audit the pill opens, which is the surface that CAN show them.
  it("records no coordinate nothing can render", async () => {
    resolveMock.mockResolvedValue(audited({ findings: [finding()] }));
    const { check } = await run();
    expect(Object.keys(check.findings[0]).sort()).toEqual(["fix", "issue", "severity"]);
  });

  it("counts the whole read, so the reply can say it is showing a slice", async () => {
    resolveMock.mockResolvedValue(
      audited({ findings: Array.from({ length: 6 }, (_, i) => finding({ issue: `issue ${i}` })) }),
    );
    const { check } = await run();
    expect(check.total_findings).toBe(6);
    expect(check.findings).toHaveLength(3);
  });
});

/**
 * The cap decides what interrupts an owner whose thumb is over the Launch button. A flat slice
 * would drop a fatal defect to make room for a wording note, which is the one trade this must
 * never make — the rest of the read is a click away regardless.
 */
describe("keepForLaunch — the cap never costs a critical", () => {
  it("keeps every critical even past the cap", () => {
    const five = Array.from({ length: 5 }, (_, i) => finding({ severity: "critical", issue: `c${i}` }));
    expect(keepForLaunch(five)).toHaveLength(5);
  });

  it("caps the rest at three and leads with the criticals", () => {
    const mixed = [
      finding({ severity: "minor", issue: "m1" }),
      finding({ severity: "critical", issue: "c1" }),
      finding({ severity: "important", issue: "i1" }),
      finding({ severity: "minor", issue: "m2" }),
      finding({ severity: "minor", issue: "m3" }),
    ];
    const kept = keepForLaunch(mixed);
    expect(kept).toHaveLength(3);
    expect(kept[0].issue).toBe("c1");
  });

  it("is a no-op on a page with nothing wrong", () => {
    expect(keepForLaunch([])).toEqual([]);
  });
});

describe("it never takes the build down with it", () => {
  it("records 'unjudged' when the analysis throws, rather than claiming a clean read", async () => {
    resolveMock.mockRejectedValue(new Error("firecrawl is down"));
    const { notes, check } = await run();
    expect(notes).toEqual([]);
    expect(check.status).toBe("unjudged");
    expect(check.url).toBe("https://shop.com/serum");
  });

  it("records 'unjudged' when the page opened but produced no verdict", async () => {
    resolveMock.mockResolvedValue({ audit: { status: "failed" }, row: null, reused: false });
    const { check } = await run();
    expect(check.status).toBe("unjudged");
  });
});

/**
 * An objective is not match grounding. Handing the read a campaign with nothing in it but an
 * objective switches the match check ON with nothing to compare against, so the model answers it
 * off the page and proves only that the page agrees with itself.
 */
describe("what the read is told the campaign sells", () => {
  it("passes the plan's own product, price and goal as the thing to check against", async () => {
    await run({
      planData: { ...planWith("https://shop.com/serum"), campaign_goal: "First 100 orders" },
    });
    const { product } = resolveMock.mock.calls[0][0];
    expect(product.selling).toBe("Glow Serum");
    expect(product.price).toBe("$48.00");
    expect(product.objective).toBe("SALES");
    expect(product.campaign_goal).toBe("First 100 orders");
  });

  // product_focus.product_id has held the SHOPIFY id on older plans. Filing an audit under one
  // would point the row at somebody else's product or fail the foreign key outright.
  it("files the analysis under the product only when the id is the row's own", async () => {
    await run({
      planData: { product_focus: { name: "Glow Serum", landing_url: "https://shop.com/serum", product_id: "8123456789012" } },
    });
    expect(resolveMock.mock.calls[0][0].productId).toBeNull();

    resolveMock.mockClear();
    const real = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    await run({
      planData: { product_focus: { name: "Glow Serum", landing_url: "https://shop.com/serum", product_id: real } },
    });
    expect(resolveMock.mock.calls[0][0].productId).toBe(real);
  });

  // Live on blot.dev the read told a SaaS free-trial page to put $59/month on the first screen:
  // right for a checkout, wrong for a trial funnel, and unknowable from a price and an objective.
  it("loads the brand profile, so the read knows what KIND of business this is", async () => {
    businessMock.mockResolvedValue({ name: "Blot", what_they_do: "AI media buyer" });
    await run();
    expect(businessMock).toHaveBeenCalledWith(expect.anything(), "user-1");
    expect(resolveMock.mock.calls[0][0].business).toEqual({ name: "Blot", what_they_do: "AI media buyer" });
  });
});
