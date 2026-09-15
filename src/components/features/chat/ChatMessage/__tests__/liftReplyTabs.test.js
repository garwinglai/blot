import { describe, it, expect } from "vitest";
import { liftReplyTabs, restoreChoiceTabs } from "../liftReplyTabs";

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

  // Live 2026-09-15: "[Add the page link](/panel/...) [Use an Instant Form](/action/say...)" on one line showed the label twice.
  it("puts a panel button and a tab written side by side on their own lines, without repeating a label", () => {
    const md = "- If not, an Instant Form.\n\n[Add product website link](/panel/products?searchQuery=Blot) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)";
    expect(liftReplyTabs(md)).toBe("- If not, an Instant Form.\n\n[Add product website link](/panel/products?searchQuery=Blot)\n\n[Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)");
  });

  // A panel button is the same row as a tab, so it leaves a sentence the same way.
  it("lifts a panel button out of a sentence like a tab", () => {
    const md = "Add it here: [Add product price](/panel/products?searchQuery=Shoe) when you can.";
    expect(liftReplyTabs(md)).toBe("Add it here: **Add product price** when you can.\n\n[Add product price](/panel/products?searchQuery=Shoe)");
  });

  it("leaves plain text and outside links alone", () => {
    const md = "See [our site](https://blot.dev) when you can.";
    expect(liftReplyTabs(md)).toBe(md);
  });
});

describe("restoreChoiceTabs", () => {
  // Live 2026-09-15: "[Send leads to my website](https://blot.dev)" opened the site instead of answering.
  it("puts a choice written with another address back as its tab, then lifts it out of the list", () => {
    const md = "- [Send leads to my website](https://blot.dev). They land on blot.dev.\n- [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form). Inside Facebook.";
    expect(liftReplyTabs(restoreChoiceTabs(md))).toBe(
      "- **Send leads to my website**. They land on blot.dev.\n- **Use an Instant Form**. Inside Facebook.\n\n[Send leads to my website](/action/say?text=Send%20leads%20to%20my%20website)\n\n[Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)",
    );
    expect(restoreChoiceTabs("See [our site](https://blot.dev).")).toBe("See [our site](https://blot.dev).");
  });
});
