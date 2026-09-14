/**
 * refresh_creative's chat guidance names both formats: generate_ad for a still,
 * generate_reel for a clip. A fatiguing still is often fatiguing as a format,
 * and Meta's own split tests put 9:16 video with sound ahead of stills — a
 * capability nothing points at is a capability nobody has, so the guidance has
 * to name generate_reel explicitly for Blot to offer it.
 */

import { describe, it, expect } from "vitest";
import { ACTION_REGISTRY } from "../registry";
import { VIDEO_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";

describe("refresh_creative offers both formats", () => {
  const how = ACTION_REGISTRY.refresh_creative.chat.how;

  // ⚠️ Video is off in production (videoAdsEnabled.js) — beta, not ready for real
  // budget. While it's off, refresh_creative drops the format ask and the reel
  // tool entirely rather than arguing against them: a format the user picks and
  // then cannot get is worse than never offering it. These assertions follow
  // the switch, so the video branch keeps its coverage.
  if (VIDEO_ADS_ENABLED) {
    it("asks which format when the owner has not said", () => {
      expect(how).toMatch(/IMAGE OR VIDEO/);
    });

    it("names the tool that actually makes a clip", () => {
      expect(how).toMatch(/generate_reel/);
    });
  } else {
    it("does not offer a format the beta cannot build", () => {
      expect(how).not.toMatch(/IMAGE OR VIDEO/);
    });

    it("does not point at the reel tool", () => {
      expect(how).not.toMatch(/generate_reel/);
    });

    it("still reads as one instruction, not a sentence with a hole in it", () => {
      expect(how).toMatch(/before generating — For an image, generate with generate_ad/);
      expect(how).toMatch(/ask whether to push it\. ONLY on their explicit go-ahead/);
    });
  }

  it("still names the tool that makes a still", () => {
    expect(how).toMatch(/generate_ad/);
  });

  // The handoff that was broken: a clip generated in this chat is not a library asset.
  it("says a freshly generated clip can be passed to propose_creative", () => {
    expect(how).toMatch(/video_asset_id/);
    expect(how).toMatch(/just generated here/);
  });

  it("keeps the approval beat: nothing ships without an explicit go-ahead", () => {
    expect(how).toMatch(/ONLY on their explicit go-ahead/);
  });

  it("still forbids re-pitching an angle that already failed", () => {
    expect(how).toMatch(/Never re-pitch an angle that already ran and failed/);
  });

  it("is still recommendable by an analysis", () => {
    expect(ACTION_REGISTRY.refresh_creative.recommendable).toBe(true);
  });
});
