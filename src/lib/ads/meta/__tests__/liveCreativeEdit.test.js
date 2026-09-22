import { describe, it, expect } from "vitest";
import { applyCreativeEdit, creativeEditRefusal, readCreativeField } from "../liveCreativeEdit";

const LINK_SPEC = {
  page_id: "123",
  instagram_actor_id: "456",
  link_data: {
    message: "Ends Sunday",
    name: "Get 20% off",
    description: "Free shipping",
    link: "https://acme.com/p",
    image_hash: "abc123",
    call_to_action: { type: "SHOP_NOW", value: { link: "https://acme.com/p" } },
  },
};

const VIDEO_SPEC = {
  page_id: "123",
  video_data: {
    video_id: "v1",
    message: "Watch this",
    title: "The headline",
    image_url: "https://cdn/thumb.jpg",
    call_to_action: { type: "LEARN_MORE", value: { link: "https://acme.com/v" } },
  },
};

describe("the identity and the picture survive a copy edit", () => {
  it("keeps the page, the Instagram account and the image hash", () => {
    const next = applyCreativeEdit(LINK_SPEC, "headline", "New headline");
    expect(next.page_id).toBe("123");
    expect(next.instagram_actor_id).toBe("456");
    expect(next.link_data.image_hash).toBe("abc123");
    expect(next.link_data.message).toBe("Ends Sunday");
  });
  it("never mutates the live spec", () => {
    applyCreativeEdit(LINK_SPEC, "primary_text", "Changed");
    expect(LINK_SPEC.link_data.message).toBe("Ends Sunday");
  });
});

describe("each field lands where Meta keeps it", () => {
  it("primary text is `message`, which is what Ads Manager calls Primary text", () => {
    expect(applyCreativeEdit(LINK_SPEC, "primary_text", "New body").link_data.message).toBe("New body");
  });
  it("a link ad's headline is `name` and a video ad's is `title`", () => {
    expect(applyCreativeEdit(LINK_SPEC, "headline", "H").link_data.name).toBe("H");
    expect(applyCreativeEdit(VIDEO_SPEC, "headline", "H").video_data.title).toBe("H");
  });
  it("clearing an optional line removes the key instead of writing an empty string", () => {
    expect(applyCreativeEdit(LINK_SPEC, "description", "  ").link_data).not.toHaveProperty("description");
  });
});

describe("the destination lives in two places and both have to move", () => {
  it("changes the link AND the button's own copy of it, so the tap and the headline agree", () => {
    const next = applyCreativeEdit(LINK_SPEC, "link", "https://acme.com/new");
    expect(next.link_data.link).toBe("https://acme.com/new");
    expect(next.link_data.call_to_action.value.link).toBe("https://acme.com/new");
  });
  it("a video ad keeps its destination only on the button, and that moves too", () => {
    const next = applyCreativeEdit(VIDEO_SPEC, "link", "https://acme.com/new");
    expect(next.video_data.call_to_action.value.link).toBe("https://acme.com/new");
  });
  it("refuses an empty destination rather than shipping an ad with nowhere to go", () => {
    expect(() => applyCreativeEdit(LINK_SPEC, "link", "")).toThrow(/somewhere to send/);
  });
});

describe("the button keeps its destination when only the type changes", () => {
  it("swaps the type and leaves the link alone", () => {
    const next = applyCreativeEdit(LINK_SPEC, "cta", "BOOK_NOW");
    expect(next.link_data.call_to_action.type).toBe("BOOK_NOW");
    expect(next.link_data.call_to_action.value.link).toBe("https://acme.com/p");
  });
});

describe("creativeEditRefusal — what must not be edited through a single text box", () => {
  it("refuses an Advantage+ creative, which holds several versions of every line", () => {
    expect(creativeEditRefusal({ assetFeedSpec: { titles: [{ text: "a" }, { text: "b" }] } }))
      .toMatch(/flexible creative/);
  });
  it("refuses a carousel, where each card carries its own copy", () => {
    expect(creativeEditRefusal({ objectStorySpec: { link_data: { child_attachments: [{}, {}] } } }))
      .toMatch(/carousel/);
  });
  it("allows a plain link ad and a plain video ad", () => {
    expect(creativeEditRefusal({ objectStorySpec: LINK_SPEC })).toBeNull();
    expect(creativeEditRefusal({ objectStorySpec: VIDEO_SPEC })).toBeNull();
  });
  it("refuses rather than guessing when there is no creative to read", () => {
    expect(creativeEditRefusal(null)).toBeTruthy();
    expect(creativeEditRefusal({})).toBeTruthy();
  });
});

describe("readCreativeField — the before, for the ledger and the diff", () => {
  it("reads each field from whichever half of the spec holds it", () => {
    expect(readCreativeField(LINK_SPEC, "headline")).toBe("Get 20% off");
    expect(readCreativeField(LINK_SPEC, "link")).toBe("https://acme.com/p");
    expect(readCreativeField(VIDEO_SPEC, "link")).toBe("https://acme.com/v");
    expect(readCreativeField(VIDEO_SPEC, "cta")).toBe("LEARN_MORE");
  });
  it("returns null on a spec it cannot read rather than throwing mid-write", () => {
    expect(readCreativeField({ photo_data: {} }, "headline")).toBeNull();
  });
});
