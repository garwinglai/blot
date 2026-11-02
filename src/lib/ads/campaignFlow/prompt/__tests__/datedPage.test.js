import { describe, it, expect } from "vitest";
import { datedPage } from "../renderResearchBlock";

// Dogfood 2026-11-01: an earlier read's speed went out as today's fact. Its date rides in its own words.
describe("an earlier page read", () => {
  it("says its date inside the speed and the findings", () => {
    const page = datedPage({ checked_on: "Oct 29, 2026", speed: "very slow: 4.4s to show the main content on a phone", findings: [{ issue: "Facebook scripts block rendering" }] });
    expect(page.speed).toMatch(/4\.4s.*from a check on Oct 29, 2026/);
    expect(page.findings).toMatchObject({ checked_on: "Oct 29, 2026" });
  });
  it("leaves a read with no date as it is", () => {
    expect(datedPage({ speed: "fast" })).toEqual({ speed: "fast" });
  });
});

import { chatBrand, chatPage } from "../renderResearchBlock";

// Dogfood 2026-11-01: campaign angles were the brand kit's lines and the page's text said back.
describe("what the chat's research shows Blot", () => {
  it("keeps who the business is and who buys, never its value props or voice lines", () => {
    const brand = chatBrand({ business: { name: "Blot", description: "An AI media buyer.", value_props: ["Hey Blot, why is my cost per sale going up?"] }, buyer: { who: "founders" }, voice: { examples: ["Meta keeps changing."], tone: ["plain"], words_to_avoid: ["synergy"] } });
    expect(JSON.stringify(brand)).not.toMatch(/cost per sale|Meta keeps changing|plain/);
    expect(brand).toMatchObject({ business: { name: "Blot", description: "An AI media buyer." }, buyer: { who: "founders" }, voice: { words_to_avoid: ["synergy"] } });
  });
  it("keeps the page's offer and dated findings, never its raw copy", () => {
    const page = chatPage({ promotion: "7-day free trial", checked_on: "Oct 29, 2026", speed: "slow: 4.4s", site_copy: [{ text: "We got rejected by every agency" }] });
    expect(page.site_copy).toBeUndefined();
    expect(page.promotion).toBe("7-day free trial");
    expect(page.speed).toMatch(/Oct 29, 2026/);
  });
});
