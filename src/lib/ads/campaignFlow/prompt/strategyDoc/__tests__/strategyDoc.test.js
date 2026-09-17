import { describe, it, expect } from "vitest";
import { renderStrategyDocument, strategyDocBlocks, strategyDocContext } from "..";
import { conversation, STRATEGY } from "./fixture";

const ctx = (strategy) => strategyDocContext(conversation(strategy), { productId: "p1" });
const render = (marker, strategy) => strategyDocBlocks(() => ctx(strategy)).find((b) => b.marker === marker).render();
/** The data inside a section's ```blot-<kind> block. */
const data = (text, kind) => JSON.parse(text.match(new RegExp("```blot-" + kind + "\\n(.*)\\n```"))[1]);

describe("strategy document sections", () => {
  it("opens with the plan's four numbers as cards", () => {
    expect(data(render("{{summary}}"), "stats").items).toEqual([
      { label: "Campaign type", value: "Leads", note: "Your website, blot.dev" },
      { label: "Daily budget", value: "$50", note: "The amount you set" },
      { label: "Goal cost", value: "$61.70 per lead", note: "From your own ads' results" },
      { label: "First 30 days", value: "About 24 leads", note: "Keeps running after that, with no end date" },
    ]);
  });

  it("charts the cost evidence against the goal, with the reason and one link per benchmark site", () => {
    const out = render("{{goal_cost}}");
    expect(out.startsWith("## How I set the goal cost")).toBe(true);
    const bars = data(out, "bars");
    expect(bars.rows.map((r) => [r.label, r.display])).toEqual([["Your ads so far", "$61.70"], ["Benchmark reports", "$94.12"]]);
    expect(bars.rows[1].note).toBe("Range $60.50 to $151.26");
    expect(bars.lines).toEqual([{ label: "Goal", cents: 6170, display: "$61.70" }]);
    expect(out).toContain("Your own ads got leads at about $62 each.");
    expect(out).toContain("Benchmark reports read: [superads.ai](https://www.superads.ai/a), [aimers.io](https://aimers.io/b)");
  });

  it("says what the budget brings in and where it sits against learning", () => {
    const rows = data(render("{{budget}}"), "facts").rows;
    expect(render("{{budget}}").startsWith("## What $50 a day can do")).toBe(true);
    expect(rows.map((r) => r.value)).toEqual(["About 5.7", "About 24", "Needs about 50 leads a week, which takes about $445 a day"]);
  });

  it("names what we are testing and how the winner is picked", () => {
    const out = render("{{test}}");
    expect(out.startsWith("## What we are testing")).toBe(true);
    expect(data(out, "facts").rows).toEqual([
      { label: "The question", value: "Which reason gets founders to start a trial?" },
      { label: "What we compare", value: "2 angles, 2 ads each" },
      { label: "How we pick the winner", value: "First by click rate, once each angle has about 5,000 views. Then by cost per lead, once each angle has about 25 leads" },
      { label: "What each angle gets in 30 days", value: "About 4,888 views and about 12 leads", note: "That's short of what picking a winner needs, so the call comes once the data gets there, after the first 30 days." },
    ]);
  });

  it("shows the ads as cards under their angle, and the plan after launch as a timeline", () => {
    const ads = data(render("{{ads}}"), "ads");
    expect(render("{{ads}}").startsWith("## The 4 ads we'll run\n\nTwo angles, two ads each.")).toBe(true);
    expect(ads.note).toBe("No offer. These ads run at full price.");
    expect(ads.angles.map((a) => [a.name, a.ads.map((x) => x.label)])).toEqual([["Runs your whole campaign", ["Ad 1", "Ad 2"]], ["Spent on ads, got nothing", ["Ad 3", "Ad 4"]]]);
    const timeline = data(render("{{watch_plan}}"), "timeline");
    expect(timeline.stretches[1].triggers[0]).toEqual({
      kind: "data", label: "Results",
      when: "If one angle's click rate is half the other's after 5,000 views each",
      then: "I'll ask you to approve moving its $25 a day to the other angle.",
    });
  });

  it("lists the settings with why each was chosen", () => {
    const rows = data(render("{{settings}}"), "facts").rows;
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Campaign type", "Leads"], ["Where people sign up", "Your website, blot.dev"], ["Who sees the ads", "Advantage+ audience: Meta picks who sees each ad"],
      ["Location", "United States"], ["Watch window", "30 days, with no end date"], ["Offer", "None. The ads run at full price"], ["Bidding", "Meta sets the bids"],
    ]);
  });

  it("ends by saying exactly what happens after they approve", () => {
    expect(render("{{next_steps}}")).toBe([
      "## What happens next", "",
      "1. **You approve this plan** with the button below. Or tell me what to change, and I'll revise it first.",
      "2. **I write an image prompt for each of the 4 ads.** You approve or edit each one before any image is made.",
      "3. **Once you approve the prompts, I make the images and set up the campaign as a draft** for you to review.",
      "4. **Nothing runs or spends until you launch it.**",
    ].join("\n"));
    const theirs = { ...STRATEGY, ads: STRATEGY.ads.map((a, i) => (i === 0 ? { ...a, creative_source: "owner_asset", asset_id: "x" } : a)) };
    expect(render("{{next_steps}}", theirs)).toContain("2. **I write an image prompt for Ad 2, Ad 3 and Ad 4.**");
  });

  it("renders nothing without a strategy on record", () => {
    strategyDocBlocks(() => strategyDocContext({ metadata: {} }, { productId: "p1" })).forEach((b) => expect(b.render()).toBe(""));
  });
});

describe("renderStrategyDocument", () => {
  it("assembles the whole first proposal in order, Blot's words included, ending with the approve button", () => {
    const doc = renderStrategyDocument(ctx(), { goButton: "[Approve and write image prompts](/action/go)" });
    const order = [
      "A leads campaign at $50 a day",
      "```blot-stats",
      "## What I found\n\n- **Your pixel recorded 94 leads in 28 days.** Meta has signal to learn from.",
      "## How I set the goal cost",
      "## What $50 a day can do",
      "A signup isn't a paying customer yet.",
      "## What we are testing",
      "## Who the ads are for",
      "## The 4 ads we'll run",
      "## Campaign settings",
      "## How I'll run it after launch",
      "## Fix before launch\n\n- **Your page takes 4.4s to load on a phone.** Compress the hero images.",
      "## Still open\n\n- **How long a subscriber stays.** It sets the most a signup can cost. Reply with a rough number of months.",
      "## What happens next",
      "[Approve and write image prompts](/action/go)",
    ];
    const at = order.map((s) => doc.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(doc.endsWith("[Approve and write image prompts](/action/go)")).toBe(true);
    expect(doc).not.toContain("{{");
  });

  it("leaves out the optional sections when there's nothing in them", () => {
    const doc = renderStrategyDocument(ctx({ ...STRATEGY, tradeoffs: "", fix_before_launch: [], still_open: [] }));
    expect(doc).not.toContain("## Fix before launch");
    expect(doc).not.toContain("## Still open");
    expect(doc).not.toMatch(/\n\n\n/);
  });

  it("is empty without a strategy on record", () => {
    expect(renderStrategyDocument(null)).toBe("");
  });
});
