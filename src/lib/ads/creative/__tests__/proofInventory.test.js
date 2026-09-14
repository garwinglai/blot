import { describe, it, expect } from "vitest";
import {
  PROOF_KEY, resolveProofInventory, hasUsableProof, printableProof,
  normalizeProofPoint, PROOF_LIMITS,
} from "../proofInventory";
import { resolveShotMenu, renderShotMenuBlock } from "../shotMenu";

/**
 * ⚠️ Owner-stated, never inferred. A model asked for "5,000+ businesses trust us"
 * with nothing in front of it writes it, fluently, and a fabricated customer count in
 * a paid ad is the invented review in a new costume: rendered perfectly, false in the
 * sentence, invisible to a gate that only checks pixels.
 */
const guidance = (points) => ({ [PROOF_KEY]: points });

describe("resolveProofInventory", () => {
  it("finds nothing on a fresh account, which is the common case", () => {
    expect(resolveProofInventory({})).toEqual([]);
    expect(resolveProofInventory({ adGuidance: {} })).toEqual([]);
    expect(hasUsableProof(resolveProofInventory({}))).toBe(false);
  });

  it("carries the owner's claim exactly as stated", () => {
    const out = resolveProofInventory({
      adGuidance: guidance([{ kind: "customer_count", claim: "5,450+ businesses" }]),
    });
    expect(out).toEqual([{ kind: "customer_count", claim: "5,450+ businesses", source: "owner" }]);
  });

  it("counts real reviews as proof the owner already holds", () => {
    const out = resolveProofInventory({ reviews: [{ body: "x" }, { body: "y" }] });
    expect(hasUsableProof(out)).toBe(true);
    expect(out[0].source).toBe("reviews");
  });

  it("drops a claim too vague or too long to set in a picture", () => {
    const out = resolveProofInventory({
      adGuidance: guidance([
        { kind: "result", claim: "ok" },
        { kind: "result", claim: "x".repeat(PROOF_LIMITS.MAX_CLAIM + 1) },
        { kind: "badge", claim: "G2 Leader, Spring 2026" },
      ]),
    });
    expect(out.map((p) => p.claim)).toEqual(["G2 Leader, Spring 2026"]);
  });

  it("files an unknown kind as a result rather than dropping the fact", () => {
    const out = resolveProofInventory({
      adGuidance: guidance([{ kind: "vibes", claim: "Cut our CPA by half" }]),
    });
    expect(out[0].kind).toBe("result");
  });

  /**
   * ⚠️ "3 customer review(s) on file" is not an ad line. It exists so a business with
   * reviews still reaches the proof shot; printing it would be a fact about the
   * account, not about the product.
   */
  it("keeps the review tally out of what an ad may print", () => {
    const inv = resolveProofInventory({
      adGuidance: guidance([{ kind: "certification", claim: "SOC 2 Type II" }]),
      reviews: [{ body: "great" }],
    });
    expect(hasUsableProof(inv)).toBe(true);
    expect(printableProof(inv).map((p) => p.claim)).toEqual(["SOC 2 Type II"]);
  });
});

describe("normalizeProofPoint", () => {
  it("refuses a claim nothing could be built from", () => {
    expect(normalizeProofPoint({ kind: "result", claim: "  " })).toBeNull();
    expect(normalizeProofPoint({ kind: "result", claim: "no" })).toBeNull();
    expect(normalizeProofPoint(null)).toBeNull();
  });

  it("keeps the wording and the kind", () => {
    const p = normalizeProofPoint({ kind: "named_customer", claim: "Used by HSBC" });
    expect(p.claim).toBe("Used by HSBC");
    expect(p.kind).toBe("named_customer");
  });
});

describe("the proof shot on the menu", () => {
  const blot = { industry: "Technology & SaaS", business_description: "AI media buyer" };

  it("is not offered when the advertiser has no credential", () => {
    const menu = resolveShotMenu({ brandKit: blot, allowProof: false });
    expect(menu.available.map((r) => r.name)).not.toContain("proof on the wall");
    expect(menu.unavailable.map((r) => r.name)).toContain("proof on the wall");
  });

  it("appears once they state one", () => {
    const menu = resolveShotMenu({ brandKit: blot, allowProof: true });
    expect(menu.available.map((r) => r.name)).toContain("proof on the wall");
  });

  // ⚠️ A wrong ask is worse than no ask. Attributing the gate by flag rather than by
  // shot would tell the owner to go find a customer review when the shot wants a
  // certification.
  it("asks for the evidence THAT shot needs, not whichever gate is off", () => {
    const menu = resolveShotMenu({ brandKit: blot, allowProof: false, allowPersonIdentity: false });
    const need = (n) => menu.unavailable.find((r) => r.name === n)?.needs;
    expect(need("proof on the wall")).toMatch(/credential/i);
    expect(need("proof on the wall")).toMatch(/save_proof_point/);
    expect(need("founder / talking head")).toMatch(/photo of a real person/i);
  });

  it("frames the gap as something to ask for", () => {
    const block = renderShotMenuBlock(resolveShotMenu({ brandKit: blot, allowProof: false }));
    expect(block).toMatch(/ASK the owner/i);
    expect(block).toMatch(/proof on the wall — needs/);
  });
});
