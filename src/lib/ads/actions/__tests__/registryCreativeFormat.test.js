/**
 * refresh_creative's chat guidance names the tool that makes a still, and no video: Blot makes
 * none yet (coming soon, 2026-10-05). A clip the owner already has can still run.
 */

import { describe, it, expect } from "vitest";
import { ACTION_REGISTRY } from "../registry";

describe("refresh_creative offers what Blot can make", () => {
  const how = ACTION_REGISTRY.refresh_creative.chat.how;

  it("does not offer a format Blot cannot make, or point at a video tool", () => {
    expect(how).not.toMatch(/IMAGE OR VIDEO/);
    expect(how).not.toMatch(/generate_reel/);
  });

  it("still reads as one instruction, not a sentence with a hole in it", () => {
    expect(how).toMatch(/On their reply, generate with generate_ad/);
    expect(how).toMatch(/ask whether to push it\. ONLY on their explicit go-ahead/);
  });

  it("still names the tool that makes a still", () => {
    expect(how).toMatch(/generate_ad/);
  });

  it("says a clip the owner already has can be passed to propose_creative", () => {
    expect(how).toMatch(/video_asset_id/);
    expect(how).toMatch(/already has in their library/);
  });

  it("keeps the approval beat: nothing ships without an explicit go-ahead", () => {
    expect(how).toMatch(/ONLY on their explicit go-ahead/);
  });

  it("still forbids re-pitching an angle that already failed", () => {
    expect(how).toMatch(/Never re-pitch an angle that already ran and failed/);
  });

  it("works the angle out with the owner: Blot recommends, the owner decides", () => {
    expect(how).toMatch(/work out the angle WITH the owner/);
    // One angle engine (2026-10-30): the chat puts the angles up, as a senior media buyer.
    expect(how).toMatch(/You're a senior media buyer/);
    expect(how).toMatch(/angles carries the one they chose/);
    expect(how).toMatch(/Do NOT generate in the same turn you propose the angle/);
  });

  it("is still recommendable by an analysis", () => {
    expect(ACTION_REGISTRY.refresh_creative.recommendable).toBe(true);
  });
});
