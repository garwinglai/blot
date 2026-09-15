import { describe, it, expect, vi } from "vitest";
import {
  resolvePixelChoice, describePixel, rankPixels, PIXEL_STATE,
} from "../resolvePixelChoice";

const NOW = Date.parse("2026-09-12T12:00:00Z");
const ago = (days) => new Date(NOW - days * 86400000).toISOString();

const INTEGRATION = { access_token: "t", ad_account_id: "act_1", metadata: {} };
const lister = (pixels) => vi.fn().mockResolvedValue(pixels);

describe("describing a pixel so the choice can be made", () => {
  // A list of names alone isn't a question anyone can answer — recency
  // (which one is alive) rides on every row.
  it("says when it last fired in words, not a timestamp", () => {
    expect(describePixel({ last_fired_time: ago(0) }, NOW).recency).toBe("fired today");
    expect(describePixel({ last_fired_time: ago(1) }, NOW).recency).toBe("fired yesterday");
    expect(describePixel({ last_fired_time: ago(9) }, NOW).recency).toBe("last fired 9 days ago");
    expect(describePixel({ last_fired_time: ago(95) }, NOW).recency).toBe("last fired 3 months ago");
    expect(describePixel({ last_fired_time: null }, NOW).recency).toBe("never fired");
  });

  it("carries the same status the rest of the product computes", () => {
    expect(describePixel({ last_fired_time: ago(0) }, NOW).status).toBe("active");
    expect(describePixel({ last_fired_time: ago(30) }, NOW).status).toBe("cold_start");
  });

  it("puts the live one first and the dead one last", () => {
    const out = rankPixels([
      { id: "c", last_fired_time: null },
      { id: "a", last_fired_time: ago(30) },
      { id: "b", last_fired_time: ago(1) },
    ]);
    expect(out.map((p) => p.id)).toEqual(["b", "a", "c"]);
  });
});

// Absence, ambiguity, and a failed lookup are different things — collapsing
// them is how Blot ends up wrong about the owner's own account.
describe("resolvePixelChoice", () => {
  it("says nothing is connected when nothing is", async () => {
    expect(await resolvePixelChoice({ integration: null, listPixels: lister([]) }))
      .toEqual({ state: PIXEL_STATE.NOT_CONNECTED });
  });

  it("reads the pinned pixel without a network call at all", async () => {
    const listPixels = lister([{ id: "999" }]);
    const out = await resolvePixelChoice({
      integration: INTEGRATION,
      rows: [{ ad_account_id: "act_1", metadata: { pixel_id: "123" } }],
      listPixels,
    });
    expect(out).toMatchObject({ state: PIXEL_STATE.READ, pixelId: "123", pinned: true });
    expect(listPixels).not.toHaveBeenCalled();
  });

  /** One candidate is already decided. Asking "which of your 1 pixels" is a form field. */
  it("reads a single unpinned pixel rather than asking about it", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION, rows: [],
      listPixels: lister([{ id: "p1", name: "Site", last_fired_time: ago(1) }]), now: NOW,
    });
    expect(out).toMatchObject({ state: PIXEL_STATE.READ, pixelId: "p1", pinned: false });
  });

  it("asks which one when several are live and none is pinned", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION, rows: [],
      listPixels: lister([
        { id: "old", name: "Old Store", last_fired_time: ago(200) },
        { id: "live", name: "Main Site", last_fired_time: ago(0) },
      ]),
      now: NOW,
    });
    expect(out.state).toBe(PIXEL_STATE.CHOOSE);
    expect(out.pixels.map((p) => p.id)).toEqual(["live", "old"]);
    expect(out.pixels[0].recency).toBe("fired today");
    expect(out.pixels[1].recency).toBe("last fired 6 months ago");
  });

  it("says plainly that nothing is assigned when the account really has none", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION, rows: [], listPixels: lister([]),
    });
    expect(out).toEqual({ state: PIXEL_STATE.NONE, pixels: [] });
  });

  // A lookup that threw is not an empty account — reporting it as "none"
  // repeats the false claim by another route.
  it("separates a failed lookup from an account with no pixels", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION, rows: [],
      listPixels: vi.fn().mockRejectedValue(new Error("#100")),
    });
    expect(out).toMatchObject({ state: PIXEL_STATE.NONE, unreadable: true });
  });

  // ⚠️ One row per ad account, and an owner with two accounts is usually two
  // businesses. A pixel saved on the other account is the other business's pixel.
  it("never reads a pixel saved on another ad account", async () => {
    const listPixels = lister([]);
    const out = await resolvePixelChoice({
      integration: INTEGRATION,
      rows: [
        { ad_account_id: "act_1", metadata: {} },
        { ad_account_id: "act_other", metadata: { pixel_id: "other_business" } },
      ],
      listPixels,
    });
    expect(out.pixelId).toBeUndefined();
    expect(out.state).toBe(PIXEL_STATE.NONE);
    expect(listPixels).toHaveBeenCalledWith("t", "act_1");
  });

  /** The owner's saved pick beats a pixel that was merely measured on the same account. */
  it("prefers the pixel the owner saved on this account", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION,
      rows: [{
        ad_account_id: "act_1",
        metadata: {
          pixel_id: "saved",
          pixel_event_volumes_meta: { pixel_id: "measured", fetched_at: ago(1) },
        },
      }],
      listPixels: lister([]),
    });
    expect(out.pixelId).toBe("saved");
  });

  it("falls back to this account's measured pixel when none is saved", async () => {
    const out = await resolvePixelChoice({
      integration: INTEGRATION,
      rows: [{
        ad_account_id: "act_1",
        metadata: { pixel_event_volumes_meta: { pixel_id: "measured", fetched_at: ago(1) } },
      }],
      listPixels: lister([]),
    });
    expect(out.pixelId).toBe("measured");
  });
});
