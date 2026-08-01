import { describe, it, expect } from "vitest";
import { buildVideoAdSpec } from "../write";

describe("buildVideoAdSpec", () => {
  it("builds video_data with the processed video + thumbnail and maps copy fields", () => {
    const spec = buildVideoAdSpec({
      pageId: "p1", videoId: "v1", imageUrl: "https://meta/thumb.jpg",
      link: "https://shop.com/x", message: "Body copy", headline: "Head", description: "Support", ctaType: "SHOP_NOW",
    });
    expect(spec.page_id).toBe("p1");
    expect(spec.video_data.video_id).toBe("v1");
    expect(spec.video_data.image_url).toBe("https://meta/thumb.jpg");
    expect(spec.video_data.message).toBe("Body copy");
    // video_data uses `title` for the headline and `link_description` for the supporting line.
    expect(spec.video_data.title).toBe("Head");
    expect(spec.video_data.link_description).toBe("Support");
    expect(spec.video_data.call_to_action).toEqual({ type: "SHOP_NOW", value: { link: "https://shop.com/x" } });
  });

  it("prefers an image_hash thumbnail over image_url when both are given", () => {
    const spec = buildVideoAdSpec({ pageId: "p1", videoId: "v1", imageHash: "h1", imageUrl: "https://meta/thumb.jpg", message: "m" });
    expect(spec.video_data.image_hash).toBe("h1");
    expect(spec.video_data).not.toHaveProperty("image_url");
  });

  it("carries the instant-form id on the CTA for lead ads", () => {
    const spec = buildVideoAdSpec({ pageId: "p1", videoId: "v1", imageUrl: "t", message: "m", leadFormId: "form_1", ctaType: "SIGN_UP" });
    expect(spec.video_data.call_to_action.type).toBe("SIGN_UP");
    expect(spec.video_data.call_to_action.value.lead_gen_form_id).toBe("form_1");
  });

  it("attaches the IG actor and omits the CTA when there's no link or form", () => {
    const spec = buildVideoAdSpec({ pageId: "p1", igUserId: "ig1", videoId: "v1", imageUrl: "t", message: "m" });
    expect(spec.instagram_user_id).toBe("ig1");
    expect(spec.video_data.call_to_action).toBeUndefined();
  });
});
