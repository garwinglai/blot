import { describe, it, expect } from "vitest";
import { nextContactState, CONTACT_FIELDS } from "../contactState";

const clean = {
  contacted: false, contacted_at: null, replied: false, replied_at: null,
  contacted_linkedin: false, contacted_instagram: false, contacted_tiktok: false,
};

describe("nextContactState", () => {
  it("ticking a channel also marks them contacted", () => {
    const p = nextContactState(clean, "contacted_linkedin", true);
    expect(p.contacted_linkedin).toBe(true);
    expect(p.contacted).toBe(true);
    expect(p.contacted_at).toBeTruthy();
  });

  it("does not move the original contact date when a second channel is added", () => {
    const earlier = "2026-09-01T10:00:00.000Z";
    const row = { ...clean, contacted: true, contacted_at: earlier, contacted_linkedin: true };
    const p = nextContactState(row, "contacted_instagram", true);
    // Already contacted, so `contacted` is untouched and the date must not reset.
    expect(p.contacted).toBeUndefined();
    expect(p.contacted_at).toBeUndefined();
    expect(p.contacted_instagram).toBe(true);
  });

  it("un-ticking contacted clears every channel with it", () => {
    const row = { ...clean, contacted: true, contacted_at: "x", contacted_linkedin: true, contacted_tiktok: true };
    const p = nextContactState(row, "contacted", false);
    // "Not contacted" with "contacted on LinkedIn" still set is unreadable.
    expect(p).toMatchObject({
      contacted: false, contacted_at: null,
      contacted_linkedin: false, contacted_instagram: false, contacted_tiktok: false,
    });
  });

  it("un-ticking one channel leaves contacted alone — they may have been emailed", () => {
    const row = { ...clean, contacted: true, contacted_at: "x", contacted_linkedin: true };
    const p = nextContactState(row, "contacted_linkedin", false);
    expect(p).toEqual({ contacted_linkedin: false });
  });

  it("ticking contacted directly does not invent a channel", () => {
    const p = nextContactState(clean, "contacted", true);
    expect(p.contacted).toBe(true);
    expect(p.contacted_linkedin).toBeUndefined();
  });

  it("ticking replied also marks them contacted", () => {
    // You cannot get an answer to a message you never sent.
    const p = nextContactState(clean, "replied", true);
    expect(p.replied).toBe(true);
    expect(p.contacted).toBe(true);
    expect(p.replied_at).toBeTruthy();
  });

  it("un-ticking contacted clears replied too", () => {
    const row = { ...clean, contacted: true, contacted_at: "x", replied: true, replied_at: "y" };
    const p = nextContactState(row, "contacted", false);
    // "They replied" under "never contacted" is not a readable state.
    expect(p.replied).toBe(false);
    expect(p.replied_at).toBeNull();
  });

  it("un-ticking replied clears its timestamp but keeps contacted", () => {
    const row = { ...clean, contacted: true, contacted_at: "x", replied: true, replied_at: "y" };
    const p = nextContactState(row, "replied", false);
    expect(p).toEqual({ replied: false, replied_at: null });
  });

  it("does not reset the reply date when replied is re-ticked", () => {
    const row = { ...clean, contacted: true, contacted_at: "x", replied_at: "2026-09-01T10:00:00.000Z" };
    expect(nextContactState(row, "replied", true).replied_at).toBe("2026-09-01T10:00:00.000Z");
  });

  it("allow-lists exactly the five checkbox columns", () => {
    expect([...CONTACT_FIELDS].sort()).toEqual([
      "contacted", "contacted_instagram", "contacted_linkedin", "contacted_tiktok", "replied",
    ]);
    expect(CONTACT_FIELDS.has("page_likes")).toBe(false);
    expect(CONTACT_FIELDS.has("instagram_handle")).toBe(false);
  });
});
