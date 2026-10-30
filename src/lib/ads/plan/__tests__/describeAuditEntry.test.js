/**
 * Attribution is the whole reason a change history exists. These tests exist because
 * the tab used to credit every one of these entries to Blot, including the ones that
 * describe someone editing the campaign in Ads Manager.
 */
import { describe, it, expect } from "vitest";
import { isHistoryEntry, describeAuditEntry, auditActor, ACTOR_LABELS } from "../describeAuditEntry";

describe("describeAuditEntry", () => {
  it("credits a change made in Ads Manager to Ads Manager", () => {
    const out = describeAuditEntry({
      action: "budget_changed_externally",
      by: "meta",
      entity_type: "campaign",
      reason: "Daily budget changed outside Blot from $50.00 to $80.00.",
    });
    expect(out).toMatchObject({
      actor: "meta",
      actorLabel: "Ads Manager",
      title: "Daily budget changed",
    });
    expect(out.note).toContain("$80.00");
  });

  it("treats a webhook from Meta as Ads Manager too", () => {
    // "Meta told us" and "we noticed on a read" are the same fact to the reader: it
    // happened outside Blot.
    expect(auditActor({ by: "meta_webhook", action: "ad_rejected" })).toBe("meta");
    expect(describeAuditEntry({ by: "meta_webhook", action: "ad_rejected" }).title)
      .toBe("Meta rejected an ad");
  });

  it("credits the owner's own approved action to the owner", () => {
    const out = describeAuditEntry({ action: "campaign_paused", by: "user", action_type: "status_change" });
    expect(out).toMatchObject({ actor: "user", actorLabel: "You", title: "Campaign paused" });
  });

  it("credits Blot's own work to Blot", () => {
    expect(describeAuditEntry({ action: "plan_analyzed", by: "blot" })).toMatchObject({
      actor: "blot", actorLabel: "Blot", title: "Analysis run",
    });
  });

  it("still reads the older entries, which carry no `by` at all", () => {
    // Plans written before the `action` shape are still in the log and cannot be dropped.
    expect(describeAuditEntry({ type: "user_override" })).toMatchObject({
      actor: "user", title: "Overridden by you",
    });
    expect(describeAuditEntry({ type: "timeline_reshape", superseded_count: 3 })).toMatchObject({
      actor: "blot", title: "Timeline reshaped", note: "3 future checkpoint(s) superseded.",
    });
  });

  it("says which ad set or ad an entry is about", () => {
    // Without this a plan with six ad sets shows six identical rows.
    expect(describeAuditEntry({ action: "budget_changed_externally", by: "meta", entity_type: "adset" }).title)
      .toBe("Daily budget changed (ad set)");
    expect(describeAuditEntry({ action: "pause", by: "user", entity_type: "ad" }).title)
      .toBe("Paused (ad)");
  });

  it("makes something readable out of an action nobody wrote a title for", () => {
    // New writers get added; an unmapped action must not read as "Plan event".
    expect(describeAuditEntry({ action: "some_new_thing", by: "blot" }).title).toBe("Some new thing");
  });

  it("falls back to Blot and a generic title only when there is truly nothing", () => {
    expect(describeAuditEntry({})).toMatchObject({ actor: "blot", title: "Plan event", note: null });
    expect(describeAuditEntry(null).title).toBe("Plan event");
  });

  it("titles a drift entry by the field that moved", () => {
    // One title for every kind of drift would make six different changes read
    // identically in the one place someone goes to find out what changed.
    expect(describeAuditEntry({
      action: "drift_detected", by: "meta", field: "bid_strategy",
      entity_type: "campaign", reason: "Bid strategy changed in Ads Manager.",
    })).toMatchObject({ actor: "meta", title: "Bid strategy changed" });
  });

  it("gives a drift field nobody titled a readable name anyway", () => {
    expect(describeAuditEntry({ action: "drift_detected", by: "meta", field: "attribution_window" }).title)
      .toBe("Attribution window changed");
  });

  it("says which ad set drifted", () => {
    expect(describeAuditEntry({
      action: "drift_detected", by: "meta", field: "bid_strategy", entity_type: "adset",
    }).title).toBe("Bid strategy changed (ad set)");
  });

  it("names exactly three actors", () => {
    // A fourth would need its own colour in the timeline, so adding one is deliberate.
    expect(Object.keys(ACTOR_LABELS)).toEqual(["blot", "user", "meta"]);
  });
});

describe("isHistoryEntry", () => {
  it("keeps Blot's drift baseline notes out of the change history, and everything else in", () => {
    expect(isHistoryEntry({ action: "drift_baseline" })).toBe(false);
    expect(isHistoryEntry({ action: "drift_detected" })).toBe(true);
    expect(isHistoryEntry({ action: "edit_adset", by: "blot" })).toBe(true);
  });
});
