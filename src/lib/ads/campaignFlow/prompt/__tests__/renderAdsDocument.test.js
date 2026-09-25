/**
 * The ads the owner approves, assembled from the set on record.
 *
 * ⚠️ WHAT THEY READ HAS TO BE WHAT GETS BUILT. This is the last approval before a campaign
 * exists. Live 2026-09-21, conversation 3ba770a8, with the message left to the model:
 * `checkLengths` rejected a 172-character primary text, Blot shortened it to 112 to get
 * the set recorded, and then wrote the owner's message from its own first draft. They read
 * one ad and approved another. The same turn showed no image prompt, described each
 * picture in a sentence instead, and grouped nothing by angle.
 *
 * Every assertion here is a thing that failure made possible and this renderer does not.
 */
import { describe, it, expect } from "vitest";
import { renderAdsDocument } from "../renderAdsDocument";
import { ANGLES_GO_LABEL } from "../../angles/anglesRecord";

const ad = (over = {}) => ({
  angle: "Hands off", angle_strategy: "time_saving", buyer_reason: "no time to watch an account",
  awareness: "solution_aware", hook: "Your ads shouldn't need you",
  primary_text: "Blot runs them for you every day.", headline: "Ads that run themselves",
  description: "Free for 7 days", creative_source: "generate", asset_id: null, from_owner: false, ...over,
});
const record = (version = {}) => ({
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, at: "2026-09-21T00:00:00Z", ads: [ad()], drafts: {}, opening: "You sell to founders who run their own ads.", change_summary: null, ...version }],
});
const doc = (version, opts = {}) => renderAdsDocument({ angles: record(version), ...opts });
const adsBlock = (text) => JSON.parse(text.match(/```blot-ads\n([\s\S]*?)\n```/)[1]);

describe("the copy shown is the copy recorded", () => {
  /**
   * ⚠️ VERBATIM, PUNCTUATION AND ALL. `clean` strips em dashes and semicolons — right for
   * everything Blot says in chat, catastrophic here. Caught by the scenario harness
   * 2026-09-22: recorded "an agency charges thousands for — you approve each one", shown
   * "…thousands for. You approve each one." The owner approves one sentence and Meta runs
   * another, which is the exact failure assembling this message from the record was meant
   * to end. The punctuation rule is enforced where the copy is WRITTEN instead.
   */
  it("rewrites nothing on its way to the screen", () => {
    const raw = "An agency charges thousands for that — you approve each one; it runs anyway.";
    const [angle] = adsBlock(doc({ ads: [ad({ primary_text: raw, angle: "A — B", hook: "Hook — here" })] })).angles;
    expect(angle.ads[0].primary_text).toBe(raw);
    expect(angle.ads[0].hook).toBe("Hook — here");
    expect(angle.name).toBe("A — B");
  });

  it("prints every line of an ad off the record", () => {
    const [angle] = adsBlock(doc()).angles;
    expect(angle.ads[0]).toMatchObject({
      label: "Ad 1",
      hook: "Your ads shouldn't need you",
      primary_text: "Blot runs them for you every day.",
      headline: "Ads that run themselves",
      description: "Free for 7 days",
    });
  });

  // The angle is the decision being made, and the reason behind it is the half the owner
  // is actually being asked to judge.
  it("groups the ads under their angle, with why that buyer acts", () => {
    const two = [ad(), ad({ angle: "Cost", angle_strategy: "cost_value", buyer_reason: "agencies cost more" }), ad()];
    const { angles } = adsBlock(doc({ ads: two }));
    expect(angles.map((a) => a.name)).toEqual(["Hands off", "Cost"]);
    expect(angles[0].why).toBe("no time to watch an account");
    // Position is identity across the whole set, so an angle's second ad can be Ad 3.
    expect(angles[0].ads.map((a) => a.label)).toEqual(["Ad 1", "Ad 3"]);
  });

  it("opens on the business read and what the budget can test, then the go button", () => {
    const out = doc({}, { research: { intake: { daily_budget_cents: 5000, currency: "USD" }, sections: {} } });
    expect(out).toContain("You sell to founders who run their own ads.");
    expect(out).toMatch(/\$50/);
    expect(out.trimEnd().endsWith(`[${ANGLES_GO_LABEL}](/action/go)`)).toBe(true);
  });
});

describe("the picture", () => {
  const drafts = { 0: { overlay_text: "Set it and forget it", image_prompt: 'A quiet desk at dawn, one screen lit. "Set it and forget it" sits large across the top, with "From $29" beneath it.' } };

  /**
   * ⚠️ THE PROMPT SHOWN IS THE PROMPT THAT RUNS. It is written onto the box as
   * `approved_scene` at build and used verbatim, so this is the instruction the owner is
   * approving. Never trimmed: a summary is a different picture.
   */
  it("carries the exact prompt that will make it, in full", () => {
    const [angle] = adsBlock(doc({ drafts })).angles;
    expect(angle.ads[0].picture.image_prompt).toContain("A quiet desk at dawn, one screen lit.");
  });

  /**
   * ⚠️ EVERY LINE THE FRAME WILL SET, NOT THE HEADLINE ALONE. The rest of the type used to
   * exist only inside the prompt, behind a folded bar, which is how an ad shipped claiming
   * "Auto-optimized daily" on a product whose own copy says the owner approves every move.
   * The words are the claim; the claim is what is being approved.
   */
  it("lists every word the picture will set, headline first", () => {
    const [angle] = adsBlock(doc({ drafts })).angles;
    expect(angle.ads[0].picture.words_in_picture).toEqual(["Set it and forget it", "From $29"]);
  });

  it("says nothing about words when the picture has none", () => {
    const [angle] = adsBlock(doc({ drafts: { 0: { image_prompt: "A quiet desk at dawn, one screen lit." } } })).angles;
    expect(angle.ads[0].picture.words_in_picture).toEqual([]);
  });

  /**
   * ⚠️ AN AD WHOSE PICTURE IS MADE AT RENDER TIME HAS NO PROMPT AND MUST NOT APPEAR TO.
   * A description written here is not what gets made — the scar `propose_ad_scenes` was
   * deleted over — so it says the shot is designed when it renders and offers nothing else.
   */
  it("shows no prompt for an ad that has not been drafted", () => {
    const [angle] = adsBlock(doc()).angles;
    expect(angle.ads[0].picture.image_prompt).toBeNull();
    expect(angle.ads[0].picture.text).toContain("designed when it renders");
  });

  // Their own finished ad ships as the file they gave us: nothing to direct, and its
  // thumbnail is the point.
  it("shows their own image as running untouched, with its thumbnail", () => {
    const out = doc(
      { ads: [ad({ creative_source: "owner_asset", asset_id: "a1" })], drafts: {} },
      { sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] },
    );
    const { picture } = adsBlock(out).angles[0].ads[0];
    expect(picture.text).toContain("running exactly as it is");
    expect(picture.image_url).toBe("https://x/a1.png");
    expect(picture.image_prompt).toBeUndefined();
  });
});

/**
 * ⚠️ A REVISION IS A SECOND VERSION, NOT A SECOND ATTEMPT. checkAngles sends a set back to
 * be fixed and Blot calls again — still version 1, with a change_summary describing what
 * it repaired. Live 2026-09-22 that made the owner's FIRST view of their ads read
 * "**What changed:** Rewrote every hook and the third angle in my own words instead of
 * echoing the brand kit's pain points" — Blot's notes to itself, in place of the business
 * read, the budget line and the reason the set runs over. They saw none of those.
 */
describe("a set that was sent back and fixed before anyone saw it", () => {
  const retried = { n: 1, change_summary: "Rewrote every hook in my own words and made each ad name Blot." };

  it("still opens on the business read, not on the repair notes", () => {
    const out = doc(retried, { research: { intake: { daily_budget_cents: 5000, currency: "USD" }, sections: {} } });
    expect(out).toContain("You sell to founders who run their own ads.");
    expect(out).not.toContain("What changed:");
    // And the budget line survives with it — a revision drops it, an attempt must not.
    expect(out).toMatch(/\$50/);
  });
});

/**
 * ⚠️ IT IS JOINED ONTO THE BUDGET LINE, SO IT HAS TO READ AS THE NEXT SENTENCE. The schema
 * asked Blot to "start at because" and it did, literally — live 2026-09-22 the owner read
 * "...which is winning. because two ads per angle lets each argument fail on its
 * execution." A lowercase word after a full stop, in the one paragraph arguing for the
 * owner's money.
 */
describe("the reason a set runs over the ceiling", () => {
  const over = (reason) => doc(
    { ads: [ad(), ad({ angle: "B", angle_strategy: "cost_value" }), ad({ angle: "C", angle_strategy: "social_proof" })], over_ceiling_reason: reason },
    { research: { intake: { daily_budget_cents: 5000, currency: "USD" }, sections: { economics: { options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 } }] } } } },
  );

  it("reads as a sentence however Blot handed it over", () => {
    expect(over("because each angle needs two shots")).toContain(". Because each angle needs two shots.");
    expect(over("Because each angle needs two shots.")).toContain(". Because each angle needs two shots.");
  });

  it("says nothing extra when the set is inside the ceiling", () => {
    const inside = doc({ ads: [ad()], over_ceiling_reason: null });
    expect(inside).not.toContain("Because");
  });
});

describe("a revision", () => {
  const revised = { n: 2, change_summary: "Swapped the cost angle for a speed one, you said price isn't the objection." };

  /**
   * They read the business read one message ago. Repeating it on every revision is how a
   * short exchange starts to feel like being sold to twice.
   */
  it("leads with what changed, not with the business read again", () => {
    const out = doc(revised);
    expect(out).toContain("**What changed:** Swapped the cost angle");
    expect(out).not.toContain("You sell to founders");
  });

  it("still carries the whole set and the go button", () => {
    const out = doc(revised);
    expect(adsBlock(out).angles[0].ads).toHaveLength(1);
    expect(out).toContain(`[${ANGLES_GO_LABEL}](/action/go)`);
  });

  /**
   * ⚠⚠ A SET OVER THE CEILING EXPLAINS ITSELF ON EVERY VERSION.
   *
   * Dropping the budget line is right when the set fits — they read it a message ago. It is
   * wrong when the set is OVER the ceiling, because then it is not a recap, it is the only
   * thing on screen explaining why they are looking at more ads than the budget reads.
   *
   * Live 2026-09-25, conversation 100c803b: $50/day reads 2 ads, Blot wrote 4 with a good
   * reason, the owner revised one picture, and version 2 showed neither the budget line nor
   * the reason. Owner: "says budget cleanly supports 2, then why does blot offer 4 ads?
   * blot also doesn't explain why it thinks that." It had explained, once, one message back.
   */
  const overSet = {
    ...revised,
    ads: [ad(), ad({ hook: "b" }), ad({ hook: "c" }), ad({ hook: "d" }), ad({ hook: "e" }), ad({ hook: "f" })],
    over_ceiling_reason: "Each angle carries two executions so a bad hook buries the wording, not the argument.",
  };
  const tightBudget = { intake: { daily_budget_cents: 5000, currency: "USD" }, sections: {} };

  it("keeps the reason on a revision when the set runs over the ceiling", () => {
    const out = doc(overSet, { research: tightBudget });
    expect(out).toContain("**What changed:**");
    expect(out).toContain("Each angle carries two executions");
    expect(out).toMatch(/reads about \d+ ads? cleanly, and this set has 6/);
  });

  // And the original restraint is untouched: a set that FITS still leads with what moved.
  it("still drops the budget line on a revision that fits", () => {
    const out = doc(revised, { research: tightBudget });
    expect(out).toContain("**What changed:** Swapped the cost angle");
    expect(out).not.toMatch(/realistically funds about/);
  });
});

/**
 * ⚠️ NOTHING RECORDED MEANS NOTHING TO SHOW, AND THE CALLER NEEDS TO KNOW. runBlot holds
 * Blot's streamed text on this step and sends this instead — so an empty string here is
 * what releases the held text and keeps a question-and-answer turn working.
 */
describe("when there is nothing on record", () => {
  it("renders nothing at all", () => {
    expect(renderAdsDocument({ angles: null })).toBe("");
    expect(renderAdsDocument({ angles: { version: 1, current: 1, versions: [{ n: 1, ads: [] }] } })).toBe("");
    expect(renderAdsDocument({})).toBe("");
  });
});
