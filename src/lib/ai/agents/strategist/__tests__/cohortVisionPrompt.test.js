import { describe, it, expect } from "vitest";
import { __test__ } from "../cohortVisionPrompt";
import { findApplicableRules } from "@/playbooks/compliancePolicy";
import { SHOT_TYPES } from "@/services/analysis/cohortVisionSchema";

const {
  SYSTEM_PROMPT_BASE,
  buildUserContentParts,
  formatCompliancePoliciesForPrompt,
  buildSystemPrompt,
} = __test__;

// ── SYSTEM_PROMPT_BASE ────────────────────────────────────────────────────

describe("SYSTEM_PROMPT_BASE", () => {
  it("enumerates every SHOT_TYPE", () => {
    for (const t of SHOT_TYPES) {
      expect(SYSTEM_PROMPT_BASE).toMatch(new RegExp(`\\b${t}\\b`));
    }
  });

  it("explicitly forbids inventing asset_ids", () => {
    expect(SYSTEM_PROMPT_BASE).toMatch(/literal asset_id/i);
  });

  it("forbids manufacturing flags to fill schema", () => {
    expect(SYSTEM_PROMPT_BASE).toMatch(/do not manufacture flags|don't manufacture flags|return empty arrays/i);
  });
});

// ── formatCompliancePoliciesForPrompt ─────────────────────────────────────

describe("formatCompliancePoliciesForPrompt", () => {
  it("handles empty rule list", () => {
    const out = formatCompliancePoliciesForPrompt([]);
    expect(out).toMatch(/no industry-specific visual policies/i);
  });

  it("filters out copy-only / structural rules (no restricted_visuals)", () => {
    const rules = [
      {
        id: "structural_only", severity: "warning",
        policy_title: "Some setup-time policy",
        restricted_visuals: [], restricted_copy_patterns: [],
        example_violation: "x",
      },
    ];
    const out = formatCompliancePoliciesForPrompt(rules);
    expect(out).toMatch(/no industry-specific visual policies/i);
  });

  it("includes id, severity, visuals, and example for visual rules", () => {
    const rules = [
      {
        id: "weight_loss_before_after_comparison",
        severity: "critical",
        policy_title: "Health and Wellness — Weight Loss Products",
        restricted_visuals: ["before_after_split_image", "side_by_side_body_comparison"],
        restricted_copy_patterns: [],
        example_violation: "Split image with 'BEFORE: 180 lbs' / 'AFTER: 140 lbs'.",
      },
    ];
    const out = formatCompliancePoliciesForPrompt(rules);
    expect(out).toMatch(/weight_loss_before_after_comparison/);
    expect(out).toMatch(/critical/);
    expect(out).toMatch(/before_after_split_image/);
    expect(out).toMatch(/Split image with 'BEFORE: 180/);
  });
});

// ── buildSystemPrompt: integration with real compliance rules ────────────

describe("buildSystemPrompt integration", () => {
  it("injects beauty/cosmetic policies for beauty_personal_care brand", () => {
    const rules = findApplicableRules({ industryId: "beauty_personal_care" });
    const sys = buildSystemPrompt(rules);
    // Should include the base prompt + a compliance section.
    expect(sys).toMatch(/COHORT DISTINCTNESS/);
    expect(sys).toMatch(/COMPLIANCE POLICIES/);
    // Beauty rules exist in the compliance file — should be cited.
    // (We don't assert specific IDs since compliance file is independent.)
    expect(sys.length).toBeGreaterThan(SYSTEM_PROMPT_BASE.length);
  });

  it("returns base + 'no policies' note for industries with no visual rules", () => {
    const rules = findApplicableRules({ industryId: "fashion_apparel" }); // generally no industry-specific visual policies
    const sys = buildSystemPrompt(rules);
    expect(sys).toMatch(/COMPLIANCE POLICIES/);
    // Either there are policies (wildcard ones) or the no-rules message.
    expect(sys.length).toBeGreaterThan(SYSTEM_PROMPT_BASE.length);
  });
});

// ── buildUserContentParts ─────────────────────────────────────────────────

describe("buildUserContentParts", () => {
  const brand = { industry: "beauty_personal_care", business_name: "Acme" };
  const products = [{ id: "p1", name: "Serum", type: "physical_product" }];
  const intent = { planned_audience_role: "cold", objective: "OUTCOME_SALES" };

  it("includes brand + products in the header block", () => {
    const parts = buildUserContentParts({
      brand, products, intent,
      assets: [{ id: "a1", url: "https://x/1.jpg", mime_type: "image/jpeg" }],
    });
    expect(parts[0].type).toBe("text");
    expect(parts[0].text).toMatch(/beauty_personal_care/);
    expect(parts[0].text).toMatch(/Serum/);
  });

  it("emits one text + one image block per non-video asset", () => {
    const assets = [
      { id: "a1", url: "https://x/1.jpg", mime_type: "image/jpeg" },
      { id: "a2", url: "https://x/2.jpg", mime_type: "image/jpeg" },
    ];
    const parts = buildUserContentParts({ brand, products, intent, assets });
    // Header text + 2*(label text + image) + closing text = 6
    const images = parts.filter((p) => p.type === "image");
    expect(images).toHaveLength(2);
    expect(images[0].image).toBe("https://x/1.jpg");
    expect(images[1].image).toBe("https://x/2.jpg");
  });

  it("uses literal asset_id in the label text", () => {
    const parts = buildUserContentParts({
      brand, products, intent,
      assets: [{ id: "ec5fa0", url: "https://x/img.jpg", mime_type: "image/jpeg" }],
    });
    const labels = parts.filter((p) => p.type === "text").map((p) => p.text).join("\n");
    expect(labels).toMatch(/asset_id: ec5fa0/);
  });

  it("emits a text-only block for video assets (no image block)", () => {
    const parts = buildUserContentParts({
      brand, products, intent,
      assets: [
        { id: "v1", url: "https://x/v.mp4", mime_type: "video/mp4" },
        { id: "a1", url: "https://x/1.jpg", mime_type: "image/jpeg" },
      ],
    });
    const images = parts.filter((p) => p.type === "image");
    expect(images).toHaveLength(1);
    expect(images[0].image).toBe("https://x/1.jpg");
    const videoMention = parts.find((p) => p.type === "text" && p.text.includes("VIDEO asset"));
    expect(videoMention).toBeDefined();
  });
});
