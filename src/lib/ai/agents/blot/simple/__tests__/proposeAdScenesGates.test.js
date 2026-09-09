import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ⚠️⚠️ THE GATES WERE BUILT AND THE PRIMARY PATH WENT AROUND THEM.
 *
 * generateOneCreative resolves the people and testimonial gates and threads them
 * into registerForAdIndex. propose_ad_scenes did not — it called
 * `registerForAdIndex(i, businessType)` with no opts — and propose_ad_scenes IS
 * the art director for the live campaign flow. It drafts the scenes the owner
 * approves, and an approved scene then SHORT-CIRCUITS generateOneCreative's own
 * gated call. So the gated path was the one that never ran.
 *
 * Found by running the product on 2026-08-16. Every check against the gate had
 * passed, because every check went through the door the product does not use:
 * the harness, and generateOneCreative directly. An advertiser with no founder
 * photo and no consent could still be assigned "the person"; one with no reviews
 * could still be assigned "the customer's own words". Those are the two shots
 * whose entire failure mode is a confident, well-rendered lie.
 *
 * This is a SOURCE test on purpose. The bug is not "the resolver is wrong" — the
 * resolvers are covered by their own unit tests and were correct throughout. The
 * bug is a call site that forgot an argument, and the only thing that catches
 * that class is asserting the argument is there.
 */
const SRC = readFileSync(
  join(process.cwd(), "src/lib/ai/agents/blot/simple/proposeAdScenes.js"),
  "utf8",
);

describe("propose_ad_scenes gates the register menu", () => {
  it("resolves both gates from the advertiser's real data", () => {
    expect(SRC).toMatch(/resolvePeopleSource\(/);
    expect(SRC).toMatch(/resolveReviewProof\(/);
    expect(SRC).toMatch(/allowPersonIdentity:\s*canDepictPerson\(/);
    expect(SRC).toMatch(/allowTestimonial:\s*canQuoteCustomer\(/);
  });

  /**
   * The actual defect: register selection has to carry the opts. A selection that
   * filters differently from the menu assigns a shot the brief does not list —
   * the exact failure that made every SaaS set come back as two ecommerce
   * registers — and, since the model can now NAME a register, a selection that
   * skipped the gates could choose back a shot removed for lack of consent.
   *
   * Selection funnels through pickRegister, so the invariant is two-part: every
   * caller hands it the gates, and inside, both the menu lookup and the fallback
   * rotation receive them.
   */
  it("passes the gates into EVERY register selection", () => {
    const calls = SRC.match(/pickRegister\([^)]*\)/g) || [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      // The declaration itself is `function pickRegister(ad, businessType, opts)`.
      if (/^pickRegister\(ad, businessType, opts\)$/.test(call)) continue;
      expect(call, `ungated register selection: ${call}`).toMatch(/registerOpts/);
    }
  });

  it("gates both halves of the selection inside pickRegister", () => {
    const body = SRC.slice(SRC.indexOf("export function pickRegister"));
    const fn = body.slice(0, body.indexOf("\n}\n") + 2);
    // The validated menu the model's choice is checked against...
    expect(fn).toMatch(/registerNamesForBusinessType\(businessType,\s*opts\)/);
    // ...and the positional fallback when it names one this business lacks.
    // ⚠️ `adOpts` NOW, NOT `opts`. Awareness is per-AD and the evidence gates are
    // per-SET, so the fallback takes a merged object. The invariant is unchanged —
    // the fallback must still be gated — so the next test pins the merge itself.
    expect(fn).toMatch(/registerForAdIndex\([^)]*adOpts\)/);
  });

  /**
   * ⚠️ THE MERGE IS THE GATE NOW. `optsForAd` is what carries allowPersonIdentity /
   * allowTestimonial / allowProof into every per-ad selection. If it ever stopped
   * spreading `opts` the rotation would silently go ungated again and could assign a
   * shot the brief does not list — the SaaS failure, back through a new door — while
   * every test above still passed, because they only check that SOMETHING named
   * adOpts was handed over.
   */
  it("the per-ad opts still carry the set's evidence gates", () => {
    const decl = SRC.slice(SRC.indexOf("const optsForAd"));
    const fn = decl.slice(0, decl.indexOf("});") + 3);
    expect(fn).toMatch(/\.\.\.opts/);
    expect(fn).toMatch(/awareness/);
  });

  it("hands the art director the verbatim quote alongside the menu", () => {
    expect(SRC).toMatch(/reviewProof,/);
    expect(SRC).toMatch(/\.\.\.registerOpts,/);
  });

  /**
   * ⚠️ FAILS CLOSED, unlike the validity gate which fails open. A lookup that
   * errors leaves us not knowing whether this advertiser has a photo of a real
   * person, and the safe answer to "may I depict your founder?" when nobody
   * knows is no. An unavailable register costs one shot from a menu of nine; the
   * other direction invents a human being.
   */
  it("survives an asset lookup that throws, without opening the gate", () => {
    expect(SRC).toMatch(/catch \(err\) \{[\s\S]*people-gate asset lookup failed/);
    expect(SRC).toMatch(/let gateAssets = \[\];/);
  });
});
