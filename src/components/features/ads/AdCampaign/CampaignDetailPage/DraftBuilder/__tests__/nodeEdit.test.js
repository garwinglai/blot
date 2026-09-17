import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BuilderNavTree from "../BuilderNavTree";
import EditNodeForm from "../EditNodeForm";
import { deleteCopy, describeNode, isRename, landingAfterDelete, overrideFor } from "../nodeEdit";

/**
 * Editing a node from the builder's tree: the pencil on each row, the dialog's form, what it
 * knows about the node, and the delete confirm. Rendered with `react-dom/server`.
 */
const planData = {
  campaign_name: "Blot | Traffic | Prospecting | 2026-08",
  ad_sets: [{ name: "Broad", name_override: "Broad US" }, { name: "Lookalike" }],
  // Noon UTC, so the launch date is Aug 20 in any zone the suite runs in.
  game_plan: { launch_date: "2026-08-20T12:00:00Z" },
};
const creatives = [
  { ad_index: 0, ad_set_index: 0, angle: { label: "Automation" } },
  { ad_index: 1, ad_set_index: 0, angle: { label: "SOC 2 Trust" }, name_override: "Trust ad" },
  { ad_index: 2, ad_set_index: 1, angle: { label: "3-month refund challenge" } },
];
const completeness = {
  campaign: { missing: [] },
  adSets: [{ missing: [] }, { missing: [] }],
  ads: [
    { adIndex: 0, adSetIndex: 0, name: "Automation | Image", missing: [] },
    { adIndex: 1, adSetIndex: 0, name: "Trust ad", missing: [] },
    { adIndex: 2, adSetIndex: 1, name: "3-month refund challenge | Image", missing: [] },
  ],
};
const ctx = { planData, creatives, completeness };

describe("the pencil on tree rows", () => {
  const tree = (props = {}) => renderToStaticMarkup(h(BuilderNavTree, {
    planData, completeness, node: { kind: "campaign" }, onSelect: () => {}, onAddMore: () => {}, onEdit: () => {}, ...props,
  }));
  const menus = (html) => [...html.matchAll(/aria-label="(Edit [^"]+)"/g)].map((m) => m[1]);

  it("sits on the campaign, every ad set and every ad, and not on the plan", () => {
    const labels = menus(tree());
    expect(labels).toHaveLength(6);
    expect(labels).toContain("Edit campaign");
  });

  // The pencil takes the label's space on hover, so the rail's default fit counts it.
  it("tells the rail fit to leave room for the campaign's pencil", () => {
    expect(tree()).toMatch(/data-rail-fit="true" data-rail-fit-room="24"/);
    expect(tree({ canEdit: false })).not.toContain("data-rail-fit-room");
  });

  it("stays on the only ad set, which can still be renamed", () => {
    const one = tree({ planData: { ...planData, ad_sets: [planData.ad_sets[0]] }, completeness: { ...completeness, adSets: [{ missing: [] }], ads: completeness.ads.slice(0, 2) } });
    expect(menus(one)).toHaveLength(4);
  });

  it("is gone when the draft can't be edited", () => {
    expect(menus(tree({ canEdit: false }))).toHaveLength(0);
  });

  it("is never inside the row's own button, so opening it never also selects the row", () => {
    expect(tree()).not.toMatch(/<button[^>]*aria-current[^>]*>(?:(?!<\/button>).)*aria-label="Edit/);
    expect(tree()).not.toContain("TrashIcon");
  });
});

describe("what the dialog knows about a node", () => {
  it("describes an ad set by its shown name, its automatic name and the ads inside it", () => {
    const set = describeNode({ kind: "adset", index: 0 }, ctx);
    expect(set.shownName).toBe("Broad US");
    expect(set.override).toBe("Broad US");
    expect(set.ordinal).toBe("Ad set 1");
    expect(set.autoName).not.toBe("Broad US");
    expect(set.adNames).toEqual(["Automation | Image", "Trust ad"]);
    expect(set.canDelete).toBe(true);
  });

  it("describes an ad with the ad sets it could move to", () => {
    const ad = describeNode({ kind: "ad", adIndex: 1 }, ctx);
    expect(ad.shownName).toBe("Trust ad");
    expect(ad.autoName).toBe("SOC 2 Trust | Image | 08-20-2026");
    expect(ad.adSetIndex).toBe(0);
    expect(ad.adSetOptions.map((o) => o.key)).toEqual([0, 1]);
  });

  it("will not offer to delete the last ad set", () => {
    const only = describeNode({ kind: "adset", index: 0 }, { ...ctx, planData: { ...planData, ad_sets: [planData.ad_sets[0]] } });
    expect(only.canDelete).toBe(false);
  });

  it("describes the campaign with what is inside it, and no automatic name to fall back to", () => {
    expect(describeNode({ kind: "campaign" }, ctx)).toMatchObject({
      name: "Blot | Traffic | Prospecting | 2026-08", autoName: null, adSetCount: 2, adCount: 3, canDelete: true,
    });
  });

  it("will not take a blank campaign name as a rename", () => {
    const campaign = describeNode({ kind: "campaign" }, ctx);
    expect(isRename("   ", campaign)).toBe(false);
    expect(isRename("Blot | Traffic | Prospecting | 2026-08", campaign)).toBe(false);
    expect(isRename("Blot | Traffic | Spring", campaign)).toBe(true);
  });

  it("returns nothing for a node that no longer exists", () => {
    expect(describeNode({ kind: "adset", index: 9 }, ctx)).toBeNull();
    expect(describeNode({ kind: "ad", adIndex: 9 }, ctx)).toBeNull();
  });

  // Storing the automatic name as an override would freeze it, and the name would
  // stop following the ad's angle or the ad set's audience.
  it("stores no override for a blank field or the automatic name", () => {
    expect(overrideFor("", "Auto")).toBeNull();
    expect(overrideFor("  Auto ", "Auto")).toBeNull();
    expect(overrideFor(" Mine ", "Auto")).toBe("Mine");
  });

  it("does not count an untouched name as a rename, even when its override equals the automatic name", () => {
    const target = { autoName: "Broad | US", shownName: "Broad | US", override: "Broad | US" };
    expect(isRename("Broad | US", target)).toBe(false);
    expect(isRename(" Broad | US ", target)).toBe(false);
    expect(isRename("Cold US", target)).toBe(true);
  });
});

describe("the edit form", () => {
  const form = (target) => renderToStaticMarkup(h(EditNodeForm, { target, onSave: () => {}, onAskDelete: () => {}, onCancel: () => {} }));

  it("offers the ad set move for an ad, and starts with Save disabled until something changes", () => {
    const html = form(describeNode({ kind: "ad", adIndex: 1 }, ctx));
    expect(html).toContain('aria-label="Move to ad set"');
    expect(html).toContain(">Move to<");
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
    expect(html).toContain("Delete ad");
  });

  it("gives the campaign a name and a delete, and no move", () => {
    const html = form(describeNode({ kind: "campaign" }, ctx));
    expect(html).toContain("Delete campaign");
    expect(html).not.toContain("Move to");
    expect(html).not.toContain("automatic name");
  });

  it("has no move for an ad set, and no delete on the last one", () => {
    const set = describeNode({ kind: "adset", index: 0 }, { ...ctx, planData: { ...planData, ad_sets: [planData.ad_sets[0]] } });
    const html = form(set);
    expect(html).not.toContain("Move to");
    expect(html).not.toContain("Delete ad set");
    expect(html).toContain("Shows as Ad set 1 | Broad US");
  });
});

describe("the delete step", () => {
  it("says an ad set's ads go with it, and names them", () => {
    const copy = deleteCopy(describeNode({ kind: "adset", index: 0 }, ctx));
    expect(copy.title).toBe("Delete ad set?");
    expect(copy.after).toBe(" and its 2 ads. You can't undo this.");
    expect(copy.listed).toEqual(["Automation | Image", "Trust ad"]);
    expect(copy.confirm).toBe("Delete ad set");
  });

  it("says everything in a campaign goes with it: its plan, ad sets and ads", () => {
    const copy = deleteCopy(describeNode({ kind: "campaign" }, ctx));
    expect(copy.title).toBe("Delete campaign?");
    expect(copy.after).toBe(" and everything in it. You can't undo this.");
    expect(copy.listed).toEqual(["Its plan", "2 ad sets", "3 ads"]);
    expect(copy.inline).toBe(true);
    expect(copy.confirm).toBe("Delete campaign");
  });

  it("names three ads and counts the rest, so a big set stays short", () => {
    const copy = deleteCopy({ kind: "adset", adNames: ["a", "b", "c", "d", "e"] });
    expect(copy.listed).toEqual(["a", "b", "c"]);
    expect(copy.more).toBe(2);
  });

  it("keeps an ad and an empty ad set to one sentence, with no em dash or semicolon anywhere", () => {
    expect(deleteCopy(describeNode({ kind: "ad", adIndex: 0 }, ctx))).toMatchObject({ title: "Delete ad?", after: ". You can't undo this.", listed: [] });
    expect(deleteCopy({ kind: "adset", adNames: [] })).toMatchObject({ after: ". You can't undo this.", listed: [] });
    const all = ["campaign", "adset", "ad"].map((kind) => deleteCopy(describeNode(kind === "ad" ? { kind, adIndex: 0 } : { kind, index: 0 }, ctx)));
    expect(JSON.stringify(all)).not.toMatch(/[—;]/);
  });
});

describe("where the view lands after a delete", () => {
  const set = (index, adIndexes = []) => ({ kind: "adset", index, adIndexes });

  it("moves off a deleted ad set, and off an ad that went with it", () => {
    expect(landingAfterDelete({ kind: "adset", index: 1 }, set(1))).toEqual({ kind: "adset", index: 0 });
    expect(landingAfterDelete({ kind: "ad", adIndex: 2 }, set(1, [2]))).toEqual({ kind: "adset", index: 0 });
  });

  it("follows an open ad set further down to its new place, and leaves other ads alone", () => {
    expect(landingAfterDelete({ kind: "adset", index: 2 }, set(0))).toEqual({ kind: "adset", index: 1 });
    expect(landingAfterDelete({ kind: "ad", adIndex: 0 }, set(1, [2]))).toBeNull();
  });

  it("lands on the ad's own ad set when the open ad is deleted", () => {
    expect(landingAfterDelete({ kind: "ad", adIndex: 1 }, { kind: "ad", adIndex: 1, adSetIndex: 0 })).toEqual({ kind: "adset", index: 0 });
  });
});
