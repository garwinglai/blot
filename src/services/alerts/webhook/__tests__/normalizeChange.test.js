/**
 * Subscribing to effective_status delivers changes named "field_changed". Before this,
 * the route matched only the subscribed name, so these were logged as unhandled and
 * dropped. Payload shape from Meta's "Ads webhooks: effective status" reference.
 */

import { describe, it, expect } from "vitest";
import { normalizeChange, mayEndReview } from "../normalizeChange";

describe("normalizeChange", () => {
  it("reads Meta's field_changed as an effective_status ping on that object", () => {
    const out = normalizeChange({
      field: "field_changed",
      value: { object_id: "123", object_type: "ad", changed_fields: ["effective_status"] },
    });
    expect(out.field).toBe("effective_status");
    expect(out.value).toMatchObject({ id: "123", level: "ad" });
  });

  it("leaves a field_changed about something else alone", () => {
    const raw = { field: "field_changed", value: { object_id: "1", changed_fields: ["name"] } };
    expect(normalizeChange(raw).field).toBe("field_changed");
  });

  it("passes the fields it already knew through untouched", () => {
    const raw = { field: "in_process_ad_objects", value: { id: "9", level: "AD", status_name: "Paused" } };
    expect(normalizeChange(raw)).toEqual({ field: raw.field, value: raw.value });
  });

  it("survives a change with no value", () => {
    expect(normalizeChange({ field: "field_changed" }).field).toBe("field_changed");
  });
});

describe("mayEndReview", () => {
  it("is a status change or a finished publish, never an issue ping", () => {
    expect(mayEndReview("effective_status")).toBe(true);
    expect(mayEndReview("in_process_ad_objects")).toBe(true);
    expect(mayEndReview("with_issues_ad_objects")).toBe(false);
  });
});
