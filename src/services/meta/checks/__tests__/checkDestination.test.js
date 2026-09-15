import { describe, it, expect } from "vitest";
import { checkDestination } from "../checkDestination";

const plan = (objective, landing_url = null) => ({
  objective,
  product_focus: { name: "Kit", landing_url },
  campaigns: [{ objective, ad_sets: [{}] }],
});
const ad = (ad_index, over = {}) => ({ ad_index, ad_set_index: 0, ...over });

describe("checkDestination", () => {
  it("is dropped when no ad needs a link", () => {
    const gate = checkDestination({ planData: plan("OUTCOME_AWARENESS"), creatives: [ad(0)] });
    expect(gate.severity).toBe("soft");
  });

  it("blocks a sales campaign whose ads have no link, and names the ads to open", () => {
    const gate = checkDestination({ planData: plan("OUTCOME_SALES"), creatives: [ad(0), ad(1, { landing_url: "https://shop.com/b" }), ad(2)] });
    expect(gate).toMatchObject({ id: "destination", ok: false, severity: "hard", meta: { missing_ad_indexes: [0, 2] } });
    expect(gate.detail).toMatch(/^Ad 1 and Ad 3 have no link/);
    expect(gate.detail).not.toMatch(/homepage/i);
  });

  it("passes once every ad has a link in its Destination, and the product page doesn't count", () => {
    expect(checkDestination({ planData: plan("OUTCOME_SALES", "https://shop.com/kit"), creatives: [ad(0)] }).ok).toBe(false);
    const gate = checkDestination({ planData: plan("OUTCOME_SALES"), creatives: [ad(0, { landing_url: "https://shop.com/kit" })] });
    expect(gate).toMatchObject({ ok: true, severity: "hard" });
  });
});
