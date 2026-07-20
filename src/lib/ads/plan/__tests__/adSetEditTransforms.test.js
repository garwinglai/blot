import { describe, it, expect } from "vitest";
import {
  buildAdSetDestinationUpdate, buildAdSetLandingUrlUpdate, buildAddAdSet, buildRemoveAdSet,
  buildAdSetAudienceUpdate, buildAdSetGeoUpdate, buildAdSetBudgetUpdate,
  buildAdSetCustomAudiencesUpdate, buildAdSetPlacementsUpdate, buildAdSetInterestsUpdate,
  buildAdSetOptimizationEventUpdate, buildAdSetDaypartingUpdate, buildAdSetLanguagesUpdate,
  buildAdSetAttributionUpdate, buildAdSetNameUpdate, buildSetAdSetCount,
} from "../adSetEditTransforms";
import { buildAdSetName } from "../naming";
import { getAdSets, getAdSetDestination } from "../adSetAccessors";

const flat = (adSets, extra = {}) => ({ ad_sets: adSets, pixel_id: "px1", ...extra });
const v5 = (adSets, extra = {}) => ({ campaigns: [{ ad_sets: adSets }], pixel_id: "px1", ...extra });

// Apply an update partial the way PATCH's deep-merge does (arrays wholesale).
const apply = (plan, partial) => ({ ...plan, ...partial });

// Instant Form vs website (the LEAD-firing destination) is a LEADS concept, so
// these cases pin objective: "LEADS".
describe("buildAdSetDestinationUpdate (LEADS) — changes ONE ad set, leaves the rest", () => {
  const leads = (adSets, extra = {}) => flat(adSets, { objective: "LEADS", ...extra });
  it("switches ad set 1 to WEBSITE while ad set 0 stays a form", () => {
    const plan = leads([{ name: "A", conversion_location: "INSTANT_FORM" }, { name: "B", conversion_location: "INSTANT_FORM" }]);
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 1, "WEBSITE", "https://x.com/lp"));
    expect(getAdSetDestination(next, getAdSets(next)[0])).toBe("INSTANT_FORM");
    expect(getAdSetDestination(next, getAdSets(next)[1])).toBe("WEBSITE");
    expect(getAdSets(next)[1].landing_url).toBe("https://x.com/lp");
    expect(getAdSets(next)[1].promoted_object).toEqual({
      pixel_id: "px1", custom_event_type: "LEAD", page_id: null, application_id: null, object_store_url: null,
    });
  });

  it("does NOT touch the plan-level lead_conversion_location (per-ad-set wins)", () => {
    const plan = leads([{ name: "A" }, { name: "B" }], { lead_conversion_location: "INSTANT_FORM" });
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE"));
    expect(next.lead_conversion_location).toBe("INSTANT_FORM");
  });

  it("works in the v5 campaigns[] shape", () => {
    const plan = v5([{ name: "A" }, { name: "B" }], { objective: "LEADS" });
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE"));
    expect(next.campaigns[0].ad_sets[0].conversion_location).toBe("WEBSITE");
    expect(next.campaigns[0].ad_sets[1].conversion_location).toBeUndefined();
  });

  it("switching to INSTANT_FORM sets the page promoted object", () => {
    const plan = leads([{ name: "A", promoted_object: { pixel_id: "px1" }, page_id: "pg9" }]);
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "INSTANT_FORM"));
    expect(getAdSets(next)[0].destination_type).toBe("ON_AD");
    expect(getAdSets(next)[0].optimization_goal).toBe("LEAD_GENERATION");
  });
});

// Regression: for a SALES (non-LEADS) plan the destination is always the
// website and the conversion event must stay a sales event. The transform must
// NEVER stamp LEAD, which is what made a SALES push fail at Meta.
describe("buildAdSetDestinationUpdate (SALES) — never writes LEAD", () => {
  it("keeps the plan's sales event and pixel, no LEAD", () => {
    const plan = v5([{ name: "A" }], { objective: "SALES", optimization_event: "PURCHASE" });
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE", "https://x.com/lp"));
    const set = getAdSets(next)[0];
    expect(set.conversion_location).toBe("WEBSITE");
    expect(set.optimization_event).toBe("PURCHASE");
    expect(set.promoted_object).toEqual({
      pixel_id: "px1", custom_event_type: "PURCHASE", page_id: null, application_id: null, object_store_url: null,
    });
    expect(set.landing_url).toBe("https://x.com/lp");
  });

  it("defaults to PURCHASE when the plan event isn't a valid sales event", () => {
    const plan = v5([{ name: "A" }], { objective: "SALES", optimization_event: "LEAD" });
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE"));
    expect(getAdSets(next)[0].optimization_event).toBe("PURCHASE");
    expect(getAdSets(next)[0].promoted_object.custom_event_type).toBe("PURCHASE");
  });
});

describe("buildAdSetOptimizationEventUpdate — per-ad-set conversion event", () => {
  it("sets only the target ad set's event, leaving siblings", () => {
    const plan = v5([{ name: "A", optimization_event: "PURCHASE" }, { name: "B", optimization_event: "PURCHASE" }]);
    const next = apply(plan, buildAdSetOptimizationEventUpdate(plan, 1, "ADD_TO_CART"));
    expect(getAdSets(next)[0].optimization_event).toBe("PURCHASE"); // untouched
    expect(getAdSets(next)[1].optimization_event).toBe("ADD_TO_CART");
  });
});

describe("buildAdSetLanguagesUpdate — per-ad-set languages (locales)", () => {
  it("stores deduped { key, name } locales on the target ad set only", () => {
    const plan = v5([{ name: "A", targeting: { countries: ["US"] } }, { name: "B", targeting: {} }]);
    const next = apply(plan, buildAdSetLanguagesUpdate(plan, 0, [
      { key: 6, name: "English (US)" }, { key: 6, name: "English (US)" }, { key: 23, name: "Spanish" },
    ]));
    expect(getAdSets(next)[0].targeting.locales).toEqual([{ key: 6, name: "English (US)" }, { key: 23, name: "Spanish" }]);
    expect(getAdSets(next)[0].targeting.countries).toEqual(["US"]); // preserved
    expect(getAdSets(next)[1].targeting.locales).toBeUndefined();
  });

  it("drops entries with a non-numeric key, and clears with an empty list", () => {
    const plan = v5([{ name: "A", targeting: { locales: [{ key: 6, name: "English" }] } }]);
    const withJunk = apply(plan, buildAdSetLanguagesUpdate(plan, 0, [{ name: "Nameless" }, { key: "abc" }]));
    expect(getAdSets(withJunk)[0].targeting.locales).toEqual([]);
    const cleared = apply(plan, buildAdSetLanguagesUpdate(plan, 0, []));
    expect(getAdSets(cleared)[0].targeting.locales).toEqual([]);
  });
});

describe("buildAdSetAttributionUpdate — per-ad-set attribution window", () => {
  it("stores a non-default preset key on the target ad set only", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildAdSetAttributionUpdate(plan, 0, "1d_click"));
    expect(getAdSets(next)[0].attribution_window).toBe("1d_click");
    expect(getAdSets(next)[1].attribution_window).toBeUndefined();
  });

  it("the default preset clears the stored value (unset = Meta default)", () => {
    const plan = v5([{ name: "A", attribution_window: "1d_click" }]);
    const next = apply(plan, buildAdSetAttributionUpdate(plan, 0, "7d_click_1d_view"));
    expect(getAdSets(next)[0].attribution_window).toBeNull();
  });
});

describe("buildAdSetDaypartingUpdate — per-ad-set ad schedule", () => {
  it("stores a normalized day+hour window on the target ad set only", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildAdSetDaypartingUpdate(plan, 0, { days: [5, 1, 1, 3], startHour: 8, endHour: 23 }));
    expect(getAdSets(next)[0].dayparting).toEqual({ days: [1, 3, 5], start_hour: 8, end_hour: 23 });
    expect(getAdSets(next)[1].dayparting).toBeUndefined();
  });

  it("null / empty days / inverted window clears to 24/7 (null)", () => {
    const plan = v5([{ name: "A", dayparting: { days: [1], start_hour: 8, end_hour: 23 } }]);
    expect(getAdSets(apply(plan, buildAdSetDaypartingUpdate(plan, 0, null)))[0].dayparting).toBeNull();
    expect(getAdSets(apply(plan, buildAdSetDaypartingUpdate(plan, 0, { days: [], startHour: 8, endHour: 23 })))[0].dayparting).toBeNull();
    expect(getAdSets(apply(plan, buildAdSetDaypartingUpdate(plan, 0, { days: [1], startHour: 20, endHour: 9 })))[0].dayparting).toBeNull();
  });

  it("drops out-of-range days and clamps hours", () => {
    const plan = v5([{ name: "A" }]);
    const next = apply(plan, buildAdSetDaypartingUpdate(plan, 0, { days: [0, 7, -1, 6], startHour: -3, endHour: 30 }));
    expect(getAdSets(next)[0].dayparting).toEqual({ days: [0, 6], start_hour: 0, end_hour: 24 });
  });
});

describe("buildAdSetLandingUrlUpdate", () => {
  it("sets one ad set's landing url", () => {
    const plan = flat([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildAdSetLandingUrlUpdate(plan, 1, "https://x.com/lp"));
    expect(getAdSets(next)[1].landing_url).toBe("https://x.com/lp");
    expect(getAdSets(next)[0].landing_url).toBeUndefined();
  });
});

describe("buildAddAdSet / buildRemoveAdSet — with even budget re-split", () => {
  it("adds a fresh ad set and re-splits budget to 50/50", () => {
    const plan = flat([{ name: "A", budget_split_pct: 100, ad_set_id_local: "local_a" }]);
    const next = apply(plan, buildAddAdSet(plan));
    const sets = getAdSets(next);
    expect(sets).toHaveLength(2);
    expect(sets[0].budget_split_pct).toBe(50);
    expect(sets[1].budget_split_pct).toBe(50);
    expect(sets[1].lead_form_id).toBeNull();
    expect(sets[1].ad_set_id_local).toBe("local_adset_2");
  });

  it("re-split remainder goes to the first ad set (3 → 34/33/33)", () => {
    const plan = flat([{ name: "A" }, { name: "B" }]);
    const withThree = apply(plan, buildAddAdSet(plan));
    const pcts = getAdSets(withThree).map((a) => a.budget_split_pct);
    expect(pcts).toEqual([34, 33, 33]);
  });

  it("names the new set by convention (not 'Ad set N') and drops the parent's rename", () => {
    // Parent broad set in the US, with a user rename. The clone must NOT inherit
    // the override — it names itself from its own audience + geo.
    const plan = flat([{ name: "My renamed set", name_override: "My renamed set", targeting: { countries: ["US"] } }]);
    const next = apply(plan, buildAddAdSet(plan));
    const added = getAdSets(next)[1];
    expect(added.name_override).toBeNull();
    expect(added.name).toBe("Broad | US");
  });

  it("honors config.role + config.audience_note on the new set", () => {
    const plan = flat([{ name: "A", role: "prospecting", targeting: { countries: ["US"] } }]);
    const next = apply(plan, buildAddAdSet(plan, { role: "retargeting", audience_note: "Past 30-day site visitors" }));
    const added = getAdSets(next)[1];
    expect(added.role).toBe("retargeting");
    expect(added.targeting_rationale).toBe("Past 30-day site visitors");
    // Retargeting role changes the convention name (audienceLabel reads the role).
    expect(added.name).toBe("Retargeting | US");
  });

  it("starts BROAD — drops the base set's interests + rationale (no 'Interest: Pets' clone)", () => {
    // A set already narrowed to a Pets interest, with a stale rationale.
    const plan = flat([{
      name: "Interest: Pets | US",
      role: "prospecting",
      targeting_rationale: "pet parents from the creative signals",
      targeting: { countries: ["US"], interests: [{ id: "1", name: "Pets" }], advantage_audience: true },
    }]);
    const added = getAdSets(apply(plan, buildAddAdSet(plan)))[1];
    // Audience reset → broad; geo carried over.
    expect(added.targeting.interests).toBeUndefined();
    expect(added.targeting.advantage_audience).toBe(true);
    expect(added.targeting.countries).toEqual(["US"]);
    expect(added.targeting_rationale).toBeNull();
    expect(added.name).toBe("Broad | US");
  });

  it("carries geo + placements over to the new broad set", () => {
    const plan = flat([{
      name: "A", role: "prospecting",
      targeting: { countries: ["CA"], publisher_platforms: ["facebook"], facebook_positions: ["feed"], interests: [{ id: "9", name: "Dogs" }] },
    }]);
    const added = getAdSets(apply(plan, buildAddAdSet(plan)))[1];
    expect(added.targeting.countries).toEqual(["CA"]);
    expect(added.targeting.publisher_platforms).toEqual(["facebook"]);
    expect(added.targeting.facebook_positions).toEqual(["feed"]);
    expect(added.targeting.interests).toBeUndefined(); // audience still resets
  });

  it("removes an ad set and re-splits", () => {
    const plan = flat([{ name: "A" }, { name: "B" }, { name: "C" }]);
    const next = apply(plan, buildRemoveAdSet(plan, 1));
    const sets = getAdSets(next);
    expect(sets.map((s) => s.name)).toEqual(["A", "C"]);
    expect(sets.every((s) => s.budget_split_pct === 50)).toBe(true);
  });

  it("buildAdSetNameUpdate sets the override (wins in buildAdSetName) + mirrors name; blank clears", () => {
    const plan = flat([{ name: "Broad | US", targeting: { countries: ["US"] } }, { name: "B" }]);
    const renamed = apply(plan, buildAdSetNameUpdate(plan, 0, "  Pet Lovers  "));
    const set0 = getAdSets(renamed)[0];
    expect(set0.name_override).toBe("Pet Lovers");
    expect(set0.name).toBe("Pet Lovers");
    expect(buildAdSetName(set0, { planData: renamed })).toBe("Pet Lovers"); // override wins
    expect(getAdSets(renamed)[1].name).toBe("B"); // siblings untouched
    // Blank clears the override back to the derived name.
    const cleared = apply(renamed, buildAdSetNameUpdate(renamed, 0, "  "));
    expect(getAdSets(cleared)[0].name_override).toBeNull();
    expect(buildAdSetName(getAdSets(cleared)[0], { planData: cleared })).toBe("Broad | US");
  });

  it("refuses to remove the last ad set", () => {
    const plan = flat([{ name: "A" }]);
    expect(buildRemoveAdSet(plan, 0)).toEqual({});
  });
});

describe("buildSetAdSetCount — reduction-only, drops trailing (retention) sets", () => {
  it("reduces 2 → 1, keeping the prospecting set and re-splitting to 100", () => {
    const plan = v5([
      { name: "Prospecting", role: "prospecting" },
      { name: "Retention", role: "retention" },
    ]);
    const next = apply(plan, buildSetAdSetCount(plan, 1));
    const sets = getAdSets(next);
    expect(sets.map((s) => s.name)).toEqual(["Prospecting"]);
    expect(sets[0].budget_split_pct).toBe(100);
  });

  it("reduces 3 → 2 and re-splits 50/50", () => {
    const plan = v5([{ name: "A" }, { name: "B" }, { name: "C" }]);
    const sets = getAdSets(apply(plan, buildSetAdSetCount(plan, 2)));
    expect(sets.map((s) => s.name)).toEqual(["A", "B"]);
    expect(sets.every((s) => s.budget_split_pct === 50)).toBe(true);
  });

  it("no-ops a request to grow or hold the count (add needs its own ads)", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    expect(buildSetAdSetCount(plan, 2)).toEqual({});
    expect(buildSetAdSetCount(plan, 3)).toEqual({});
  });

  it("clamps to at least one ad set", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    const sets = getAdSets(apply(plan, buildSetAdSetCount(plan, 0)));
    expect(sets.map((s) => s.name)).toEqual(["A"]);
  });
});

describe("buildAdSetAudienceUpdate — changes ONE ad set's demographics", () => {
  it("sets Advantage+ on the target ad set only, preserving others' targeting", () => {
    const plan = v5([
      { name: "A", targeting: { advantage_audience: false, age_min: 25, age_max: 40, countries: ["US"] } },
      { name: "B", targeting: { advantage_audience: false, age_min: 18, age_max: 65 } },
    ]);
    const next = apply(plan, buildAdSetAudienceUpdate(plan, 0, { advantage: true }));
    const sets = getAdSets(next);
    expect(sets[0].targeting.advantage_audience).toBe(true);
    expect(sets[0].targeting.countries).toEqual(["US"]); // geo preserved
    expect(sets[1].targeting.age_min).toBe(18); // other ad set untouched
  });

  it("sets a detailed age/gender range, clamped and normalized", () => {
    const plan = v5([{ name: "A", targeting: {} }]);
    const next = apply(plan, buildAdSetAudienceUpdate(plan, 0, { advantage: false, ageMin: 10, ageMax: 80, genders: [2, 9] }));
    const t = getAdSets(next)[0].targeting;
    expect(t.advantage_audience).toBe(false);
    expect(t.age_min).toBe(13); // clamped to 13
    expect(t.age_max).toBe(65); // clamped to 65
    expect(t.genders).toEqual([2]); // invalid gender dropped
  });
});

describe("buildAdSetBudgetUpdate — sets ONE ad set's daily budget", () => {
  it("sets budget_cents on the target ad set only, leaving the split intact", () => {
    const plan = v5([
      { name: "A", budget_split_pct: 50 },
      { name: "B", budget_split_pct: 50 },
    ]);
    const next = apply(plan, buildAdSetBudgetUpdate(plan, 0, 2500));
    const sets = getAdSets(next);
    expect(sets[0].budget_cents).toBe(2500);
    expect(sets[0].budget_split_pct).toBe(50); // split untouched (lifetime still works)
    expect(sets[1].budget_cents).toBeUndefined(); // other ad set untouched
  });

  it("floors negatives/garbage to 0", () => {
    const plan = v5([{ name: "A" }]);
    expect(getAdSets(apply(plan, buildAdSetBudgetUpdate(plan, 0, -5))) [0].budget_cents).toBe(0);
    expect(getAdSets(apply(plan, buildAdSetBudgetUpdate(plan, 0, "x"))) [0].budget_cents).toBe(0);
  });
});

describe("buildAdSetCustomAudiencesUpdate — sets ONE ad set's include/exclude audiences", () => {
  it("writes disjoint include + exclude as { id } refs on the target ad set only", () => {
    const plan = v5([{ name: "A", targeting: { countries: ["US"] } }, { name: "B", targeting: {} }]);
    const next = apply(plan, buildAdSetCustomAudiencesUpdate(plan, 0, { include: ["lal1"], exclude: ["cust1", "cust2"] }));
    const sets = getAdSets(next);
    expect(sets[0].targeting.custom_audiences).toEqual([{ id: "lal1" }]);
    expect(sets[0].targeting.excluded_custom_audiences).toEqual([{ id: "cust1" }, { id: "cust2" }]);
    expect(sets[0].targeting.countries).toEqual(["US"]); // other targeting preserved
    expect(sets[1].targeting.custom_audiences).toBeUndefined(); // other ad set untouched
  });

  it("dedups ids and clears a side when its array is empty", () => {
    const plan = v5([{ name: "A", targeting: { custom_audiences: [{ id: "old" }], excluded_custom_audiences: [{ id: "x" }] } }]);
    const next = apply(plan, buildAdSetCustomAudiencesUpdate(plan, 0, { include: ["lal1", "lal1"], exclude: [] }));
    const t = getAdSets(next)[0].targeting;
    expect(t.custom_audiences).toEqual([{ id: "lal1" }]); // deduped, replaced old
    expect(t.excluded_custom_audiences).toEqual([]); // cleared
  });
});

describe("buildAdSetPlacementsUpdate — sets ONE ad set's placements", () => {
  it("manual stores the picked platforms (invalid dropped) on the target ad set only", () => {
    const plan = v5([{ name: "A", targeting: { countries: ["US"] } }, { name: "B", targeting: {} }]);
    const next = apply(plan, buildAdSetPlacementsUpdate(plan, 0, { automatic: false, platforms: ["instagram", "bogus", "facebook"] }));
    const sets = getAdSets(next);
    expect(sets[0].targeting.publisher_platforms).toEqual(["instagram", "facebook"]);
    expect(sets[0].targeting.countries).toEqual(["US"]); // preserved
    expect(sets[1].targeting.publisher_platforms).toBeUndefined(); // untouched
  });

  it("automatic stores an empty list and clears stale position keys", () => {
    const plan = v5([{ name: "A", targeting: { publisher_platforms: ["instagram"], instagram_positions: ["reels"] } }]);
    const next = apply(plan, buildAdSetPlacementsUpdate(plan, 0, { automatic: true }));
    const t = getAdSets(next)[0].targeting;
    expect(t.publisher_platforms).toEqual([]);
    expect(t.instagram_positions).toBeUndefined(); // stale key cleared
  });

  it("persists only a strict subset of positions (full set means 'all', so omitted)", () => {
    const plan = v5([{ name: "A", targeting: {} }]);
    const next = apply(plan, buildAdSetPlacementsUpdate(plan, 0, {
      automatic: false,
      platforms: ["instagram", "facebook"],
      positions: {
        instagram: ["reels", "story"], // subset → persisted
        facebook: ["feed", "facebook_reels", "story", "video_feeds", "marketplace", "instream_video", "search", "right_hand_column"], // all → omitted
      },
    }));
    const t = getAdSets(next)[0].targeting;
    expect(t.publisher_platforms).toEqual(["instagram", "facebook"]);
    expect(t.instagram_positions).toEqual(["reels", "story"]);
    expect(t.facebook_positions).toBeUndefined();
  });

  it("drops invalid position keys and positions for unpicked platforms", () => {
    const plan = v5([{ name: "A", targeting: {} }]);
    const next = apply(plan, buildAdSetPlacementsUpdate(plan, 0, {
      automatic: false,
      platforms: ["instagram"],
      positions: { instagram: ["reels", "bogus"], facebook: ["feed"] },
    }));
    const t = getAdSets(next)[0].targeting;
    expect(t.instagram_positions).toEqual(["reels"]); // bogus dropped
    expect(t.facebook_positions).toBeUndefined(); // facebook not picked
  });
});

describe("buildAdSetInterestsUpdate — sets ONE ad set's interests", () => {
  it("stores deduped { id, name } interests on the target ad set only", () => {
    const plan = v5([{ name: "A", targeting: { countries: ["US"] } }, { name: "B", targeting: {} }]);
    const next = apply(plan, buildAdSetInterestsUpdate(plan, 0, [
      { id: "6003", name: "Yoga" }, { id: "6003", name: "Yoga" }, { id: "6004", name: "Running" },
    ]));
    const sets = getAdSets(next);
    expect(sets[0].targeting.interests).toEqual([{ id: "6003", name: "Yoga" }, { id: "6004", name: "Running" }]);
    expect(sets[0].targeting.countries).toEqual(["US"]); // preserved
    expect(sets[1].targeting.interests).toBeUndefined(); // untouched
  });

  it("drops entries missing an id or name, and clears with an empty list", () => {
    const plan = v5([{ name: "A", targeting: { interests: [{ id: "6003", name: "Yoga" }] } }]);
    const withJunk = apply(plan, buildAdSetInterestsUpdate(plan, 0, [{ id: "6005" }, { name: "Nameless" }]));
    expect(getAdSets(withJunk)[0].targeting.interests).toEqual([]);
    const cleared = apply(plan, buildAdSetInterestsUpdate(plan, 0, []));
    expect(getAdSets(cleared)[0].targeting.interests).toEqual([]);
  });
});

describe("buildAdSetGeoUpdate — changes ONE ad set's region", () => {
  it("writes flat + nested geo for the target ad set only", () => {
    const plan = v5([
      { name: "A", targeting: { countries: ["US"] } },
      { name: "B", targeting: { countries: ["US"] } },
    ]);
    const next = apply(plan, buildAdSetGeoUpdate(plan, 1, { type: "states", states: ["CA", "NY"] }));
    const sets = getAdSets(next);
    expect(sets[1].targeting.regions).toEqual(["CA", "NY"]);
    expect(sets[1].targeting.geo_locations.regions).toEqual(["CA", "NY"]);
    expect(sets[1].targeting.countries).toEqual([]); // states are exclusive
    expect(sets[0].targeting.countries).toEqual(["US"]); // other ad set untouched
  });
});
