import { describe, it, expect } from "vitest";
import { liftReplyTabs } from "../liftReplyTabs";

const TAB = "[Continue without these](/action/say?text=Continue%20without%20these)";

describe("liftReplyTabs", () => {
  it("keeps a sentence whole and puts the tab after it", () => {
    expect(liftReplyTabs(`Fix what you can, then say done or hit ${TAB} and I'll build with benchmarks.\n\nNext paragraph.`)).toBe(
      `Fix what you can, then say done or hit **Continue without these** and I'll build with benchmarks.\n\n${TAB}\n\nNext paragraph.`,
    );
  });

  it("leaves a tab that already sits on its own line", () => {
    const md = `Anything you'd change?\n\n[Approve and draft the ad images](/action/go)`;
    expect(liftReplyTabs(md)).toBe(md);
    expect(liftReplyTabs(`- ${TAB}.`)).toBe(`- ${TAB}.`);
  });

  it("leaves panel links and plain text alone", () => {
    const md = "Add it here: [Add the page link](/panel/products?searchQuery=Shoe) when you can.";
    expect(liftReplyTabs(md)).toBe(md);
  });
});
