import { describe, it, expect } from "vitest";
import {
  resolveRetentionSource, retentionIsWorthIt, awarenessFloorFor, awarenessFits,
  websiteAudienceSentinel, isUnresolvedAudience, RETENTION_SOURCE, MIN_RETENTION_AUDIENCE,
} from "../retentionAudience";

const LIVE_PIXEL = { id: "px1", status: "active", recency: "fired today" };

/**
 * ## ⚠️ THE ONLY RETENTION AUDIENCE BLOT COULD BUILD WAS ONE ALMOST NOBODY HAS
 *
 * `buildAudienceAdSets` adds its second ad set only when an UPLOADED customer list has a
 * Meta audience id. Meta needs roughly 1,000 rows at a ~40% match before such a list is
 * usable, so for most owners the retention arm silently never appeared — while
 * `getOrCreateWebsiteAudience` sat in the Meta services with zero callers and everyone
 * running ads had a pixel with traffic on it.
 */
describe("which retention audience this account can build", () => {
  it("prefers a customer list, because a buyer is not a browser", () => {
    const out = resolveRetentionSource({
      customerList: { past_customers_audience_id: "aud_9" }, pixel: LIVE_PIXEL,
    });
    expect(out.source).toBe(RETENTION_SOURCE.CUSTOMER_LIST);
    expect(out.audience.id).toBe("aud_9");
    expect(out.why).toMatch(/already bought want different ads/);
  });

  it("falls back to the people who visited when no list was uploaded", () => {
    const out = resolveRetentionSource({ customerList: null, pixel: LIVE_PIXEL });
    expect(out.source).toBe(RETENTION_SOURCE.WEBSITE_VISITORS);
    expect(out.audience.pixel_id).toBe("px1");
    expect(out.audience.id).toBeUndefined();
  });

  /** An audience Meta accepts and never fills reads as a broken campaign, not an empty one. */
  it("refuses to build one from a pixel that has never fired", () => {
    const out = resolveRetentionSource({
      pixel: { id: "px1", status: "cold_start", recency: "never fired" },
    });
    expect(out.source).toBe(RETENTION_SOURCE.NONE);
    expect(out.why).toMatch(/would be empty/);
  });

  it("says plainly there is nobody to retarget rather than implying an arm exists", () => {
    const out = resolveRetentionSource({});
    expect(out.source).toBe(RETENTION_SOURCE.NONE);
    expect(out.why).toMatch(/Prospecting only/);
  });
});

/**
 * ## ⚠️ THE PLAN DECLARES THE AUDIENCE. THE PUSH CREATES IT.
 *
 * Creating a custom audience writes to the owner's ad account, which is the kind of
 * change this product requires approval for. So a plan carries an intent with no id, the
 * owner approves the plan, and the push resolves it.
 */
describe("the unresolved-audience sentinel", () => {
  it("carries what to build and what to call it, but no id", () => {
    const s = websiteAudienceSentinel({ pixelId: "px1" });
    expect(s).toMatchObject({ pixel_id: "px1", retention_days: 30 });
    expect(s.label).toBe("Visited your site in the last 30 days");
    expect(s.id).toBeUndefined();
  });

  it("is recognisable to the push path, and a real audience is not", () => {
    expect(isUnresolvedAudience(websiteAudienceSentinel({ pixelId: "px1" }))).toBe(true);
    expect(isUnresolvedAudience({ id: "aud_9", role: "past_customers" })).toBe(false);
    expect(isUnresolvedAudience(null)).toBe(false);
    // A sentinel that lost its pixel cannot be resolved and must not be treated as pending.
    expect(isUnresolvedAudience({ source: RETENTION_SOURCE.WEBSITE_VISITORS })).toBe(false);
  });
});

/**
 * ## ⚠️ A SECOND AD SET IS NOT FREE
 *
 * ~50 conversions a week per ad set is what leaving the learning phase costs. Splitting a
 * budget that funds one across two leaves both unreadable, so "we could retarget" is not
 * a reason to retarget.
 */
describe("whether a second ad set is worth the split", () => {
  const src = RETENTION_SOURCE.WEBSITE_VISITORS;

  it("refuses the split when neither arm would leave learning", () => {
    const v = retentionIsWorthIt({ source: src, weeklyConversions: 60 });
    expect(v.worth).toBe(false);
    expect(v.why).toMatch(/roughly 30 in each/);
    expect(v.why).toMatch(/One ad set that gets out of learning beats two that never do/);
  });

  it("allows it once the volume carries both", () => {
    expect(retentionIsWorthIt({ source: src, weeklyConversions: 140 }).worth).toBe(true);
  });

  it("refuses an audience too small to deliver, whatever the budget", () => {
    const v = retentionIsWorthIt({
      source: src, weeklyConversions: 400, audienceSize: MIN_RETENTION_AUDIENCE - 1,
    });
    expect(v.worth).toBe(false);
    expect(v.why).toMatch(/take budget off prospecting and never become readable/);
  });

  /** ⚠️ null, NOT false. A guess here decides how the money is split. */
  it("declines to answer before the budget is priced", () => {
    const v = retentionIsWorthIt({ source: src, weeklyConversions: null });
    expect(v.worth).toBeNull();
    expect(v.why).toMatch(/Price the budget first/);
  });

  it("is never worth it with nobody to retarget", () => {
    expect(retentionIsWorthIt({ source: RETENTION_SOURCE.NONE }).worth).toBe(false);
  });
});

/**
 * ## ⚠️ ONE AWARENESS WRITE, NOT TWO
 *
 * The creative already records awareness per ad. A retention ad set constrains that
 * existing field rather than introducing a second one — two fields meaning awareness is
 * precisely the bug that left the awareness guidance dead for months.
 */
describe("reconciling retention with awareness", () => {
  it("floors a retargeting ad set above the cold stages", () => {
    expect(awarenessFloorFor(RETENTION_SOURCE.CUSTOMER_LIST)).toBe("product_aware");
    expect(awarenessFloorFor(RETENTION_SOURCE.WEBSITE_VISITORS)).toBe("solution_aware");
  });

  it("leaves prospecting free to run the unaware stages", () => {
    expect(awarenessFloorFor(RETENTION_SOURCE.NONE)).toBeNull();
    expect(awarenessFits("unaware", RETENTION_SOURCE.NONE)).toBe(true);
  });

  it("rejects an unaware ad pointed at people who already visited", () => {
    expect(awarenessFits("unaware", RETENTION_SOURCE.WEBSITE_VISITORS)).toBe(false);
    expect(awarenessFits("problem_aware", RETENTION_SOURCE.WEBSITE_VISITORS)).toBe(false);
    expect(awarenessFits("solution_aware", RETENTION_SOURCE.WEBSITE_VISITORS)).toBe(true);
    expect(awarenessFits("most_aware", RETENTION_SOURCE.WEBSITE_VISITORS)).toBe(true);
  });

  /** An unrecorded stage is not a violation — the creative path has its own fallback. */
  it("does not fail an ad whose awareness was never recorded", () => {
    expect(awarenessFits(null, RETENTION_SOURCE.CUSTOMER_LIST)).toBe(true);
    expect(awarenessFits("nonsense", RETENTION_SOURCE.CUSTOMER_LIST)).toBe(true);
  });
});
