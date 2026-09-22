/**
 * "Which ANGLE won", as distinct from "which ad won".
 *
 * ⚠️ THEY ARE THE SAME SENTENCE ONLY WHILE AN ANGLE HAS ONE AD, which is how the ads step
 * worked until an angle could carry more than one execution. Once it can, crediting the
 * winning ad's angle hands the result to the single luckiest execution — and puts an
 * angle with one strong ad and one weak one into the winning list and the losing list at
 * the same time. Pooling asks the question actually being asked: did this ARGUMENT beat
 * that one, across every way we said it.
 */
import { describe, it, expect } from "vitest";
import { evaluateAngles, evaluateAdCohort } from "../evaluateAdWinners";
import { buildCreativeObservations } from "../buildCreativeObservations";

// cpa is derived, never passed: a row whose cost per result disagrees with its own
// spend and conversions is not a shape Meta ever hands us, and a pooled row recomputes.
const ad = (id, over = {}) => {
  const row = { id, adsetId: "s1", conversions: 10, impressions: 10000, ctr: 2, spend_cents: 40000, ...over };
  return { ...row, cpa_cents: row.conversions > 0 ? Math.round(row.spend_cents / row.conversions) : 0 };
};
const angleOf = (map) => (a) => map[a.id] || null;

describe("pooling an angle's ads", () => {
  // The arithmetic, which has to be exact before anything built on it means anything:
  // an angle's conversions and spend ADD, and its cost per result is the pooled spend
  // over the pooled conversions — never the average of its ads' costs, which here would
  // read $39.17 instead of $38.00 and would drift further the more lopsided delivery got.
  it("pools cost per result from summed spend and conversions", () => {
    const ads = [
      ad("a1", { conversions: 12, spend_cents: 40000 }), // $33.33
      ad("a2", { conversions: 8, spend_cents: 36000 }), //  $45.00
      ad("b1", { conversions: 10, spend_cents: 32000 }), // $32.00 — best single ad
    ];
    const map = { a1: "hands_off", a2: "hands_off", b1: "cheaper" };

    const byAd = evaluateAdCohort(ads, { angleOf: angleOf(map) }).adSets[0];
    expect(byAd.winners[0].id).toBe("b1");

    // Pooled: hands_off bought 20 results for $760 ($38.00); cheaper 10 for $320 ($32).
    expect(byAd.angles.winners[0].id).toBe("cheaper");
    const loser = byAd.angles.losers[0];
    expect(loser.id).toBe("hands_off");
    expect(loser.conversions).toBe(20);
    expect(loser.spend_cents).toBe(76000);
    expect(loser.cpa_cents).toBe(3800);
    expect(loser.ad_ids).toEqual(["a1", "a2"]);
  });

  // An angle that wins on the pooled read while losing the per-ad read is the whole
  // point: two solid ads beat one lucky one.
  it("lets two steady ads beat one lucky one", () => {
    const ads = [
      ad("a1", { conversions: 10, spend_cents: 30000 }), // $30
      ad("a2", { conversions: 10, spend_cents: 30000 }), // $30
      ad("b1", { conversions: 2, spend_cents: 5000 }), //   $25 — best single ad
    ];
    const read = evaluateAdCohort(ads, { angleOf: angleOf({ a1: "A", a2: "A", b1: "B" }) }).adSets[0];
    expect(read.winners[0].id).toBe("b1");
    expect(read.angles.winners[0].id).toBe("B");
    // B pooled is still $25 — it has only one ad. The read is not rigged for pooling;
    // it just stops one ad speaking for an angle it does not represent.
    expect(read.angles.winners[0].cpa_cents).toBe(2500);
    expect(read.angles.losers[0].cpa_cents).toBe(3000);
  });

  /**
   * Click rate is a percent of each ad's OWN impressions, so averaging the percentages
   * would weight a 200-impression ad like a 20,000-impression one.
   *
   * ⚠️ IT POOLS INTO THE EARLY SIGNAL, NOT INTO A WINNER. With nothing converted there is
   * no winner at any level — the angle read is unreadable exactly like the ad read — so
   * what this checks is that the attention CONTEXT is pooled correctly, because Blot will
   * say it out loud to an owner even though it never decides anything.
   */
  it("pools click rate through impressions, not as an average of percentages", () => {
    const ads = [
      ad("a1", { conversions: 0, spend_cents: 0, impressions: 20000, ctr: 1 }),
      ad("a2", { conversions: 0, spend_cents: 0, impressions: 200, ctr: 11 }),
      ad("b1", { conversions: 0, spend_cents: 0, impressions: 10000, ctr: 1.5 }),
    ];
    const read = evaluateAngles(ads, { angleOf: angleOf({ a1: "A", a2: "A", b1: "B" }) });

    expect(read.readable).toBe(false);
    expect(read.winners).toEqual([]);
    // (20000*1% + 200*11%) / 20200 = 1.099% — not (1+11)/2 = 6%, which would have made A lead.
    expect(read.early_signal.leader_id).toBe("B");
    const pooledA = read.inconclusive.find((r) => r.id === "A");
    expect(pooledA.ctr).toBeCloseTo(1.1, 1);
  });
});

describe("when it refuses to read", () => {
  // A phantom angle would take a share of the impressions and make every other share wrong.
  it("withholds the whole read when an ad has no angle", () => {
    const ads = [ad("a1"), ad("b1")];
    expect(evaluateAngles(ads, { angleOf: angleOf({ a1: "A" }) })).toBeNull();
  });

  it("withholds it when there is only one angle to compare", () => {
    const ads = [ad("a1"), ad("a2")];
    expect(evaluateAngles(ads, { angleOf: angleOf({ a1: "A", a2: "A" }) })).toBeNull();
  });

  // Every caller without a genome to hand — an imported campaign, mainly.
  it("is simply absent when no resolver is given", () => {
    expect(evaluateAdCohort([ad("a1"), ad("b1")]).adSets[0].angles).toBeNull();
  });

  /**
   * ⚠️ NOTHING CHANGES FOR A CAMPAIGN BUILT BEFORE ANGLES COULD CARRY TWO ADS. One ad per
   * angle means every pool holds one ad, so the angle read reproduces the ad read.
   */
  it("reproduces the ad read when every angle has one ad", () => {
    const ads = [ad("a1", { conversions: 12 }), ad("b1", { conversions: 8 })];
    const read = evaluateAdCohort(ads, { angleOf: angleOf({ a1: "A", b1: "B" }) }).adSets[0];
    expect(read.winners[0].id).toBe("a1");
    expect(read.angles.winners[0].id).toBe("A");
    expect(read.angles.winners[0].cpa_cents).toBe(read.winners[0].cpa_cents);
  });
});

describe("what gets recorded as a winning angle", () => {
  const genome = new Map([["a1", { angle: "A" }], ["a2", { angle: "A" }], ["b1", { angle: "B" }]]);

  /**
   * ⚠️ THE BUG THIS CLOSES. A's strong ad wins the set and A's weak ad is a loser, so the
   * per-ad projection put A in BOTH lists — and `losing_angles` only dropped it because
   * it filters out anything already winning. The pooled read has one row per angle, so
   * an angle cannot be its own loser.
   */
  it("never lets an angle lose to itself", () => {
    const ads = [
      ad("a1", { conversions: 20, spend_cents: 40000 }), // $20 — wins the set
      ad("a2", { conversions: 4, spend_cents: 40000 }), //  $100 — loses the set
      ad("b1", { conversions: 10, spend_cents: 40000 }), // $40
    ];
    const cohort = evaluateAdCohort(ads, { completed: true, angleOf: (a) => genome.get(a.id)?.angle || null });
    const out = buildCreativeObservations(cohort, genome);

    expect(out.observations[0].angles.winner.angle).toBe("A");
    expect(out.observations[0].angles.winner.ad_ids).toEqual(["a1", "a2"]);
    expect(out.losing_angles).not.toContain("A");
    expect(out.winning_angles).toContain("A");
  });

  // No genome, no pooling — the per-ad projection is still what an imported campaign gets.
  it("falls back to the ads when there is no angle read", () => {
    const ads = [ad("a1", { conversions: 20 }), ad("b1", { conversions: 4 })];
    const out = buildCreativeObservations(evaluateAdCohort(ads, { completed: true }), genome);
    expect(out.observations[0].angles).toBeNull();
    expect(out.winning_angles).toContain("A");
  });
});
