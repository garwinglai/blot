/**
 * The SUBJECT of a clip — is the thing on screen the thing we said it was?
 *
 * Two live failures, both of which shipped a confident description of a clip that
 * showed something else, and neither of which a shape test would have caught:
 *
 *   1. The model supplied a stale `fal.media` url from an earlier generation. The
 *      gate approved the MOTION ("slow push-in toward the Leo Bed") and the wrong
 *      subject sailed straight through it, because nothing checked what was being
 *      pushed in on. Naming a product now resolves its real photo server-side.
 *   2. The resolve fixing (1) read `.url` off `resolveProductImages`, which returns
 *      a map of id → URL *string*. `.url` on a string is undefined, so the "no
 *      product photo" branch fired for EVERY product — and it told the owner the
 *      Ellie Pad had no photo while its photo sat in the product panel.
 *
 * (2) is the reason these are behavioural tests against a faked db rather than
 * assertions about which helper gets called. A test that mocked the resolver would
 * have passed with the bug in place.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/ads/creative/renderVideo", () => ({
  renderVideo: vi.fn(async () => ({ ok: true, url: "https://fal.media/c.mp4", model: "m" })),
}));
vi.mock("../emitGeneratedVideo", () => ({ emitGeneratedVideo: vi.fn(async () => ({ id: "v1", url: "https://stored/c.mp4" })) }));
vi.mock("../imageProgress", () => ({
  startImageProgress: vi.fn(() => ({ advance: vi.fn(), finish: vi.fn(), clear: vi.fn() })),
  clearImageProgress: vi.fn(),
}));

import { renderVideo } from "@/lib/ads/creative/renderVideo";
import { createGenerateReelTool } from "../generateReel";
import { readVideoJobs } from "@/lib/ads/creative/videoJobs";
import { readChatDrafts, pendingChatDrafts } from "@/lib/ads/creative/chatPromptDrafts";
import { emitGeneratedVideo } from "../emitGeneratedVideo";

const USER = "user-1";
const PAD_ID = "066806ab-54ab-4c86-afa7-05057a2920ff";
const PAD_PATH = `${USER}/ellie-pad.jpg`;
const SIGNED = "https://sb.example/storage/ellie-pad.jpg?token=abc";
// The shape of the bug: a url the model produced, pointing at a past generation.
const STALE = "https://v3b.fal.media/files/b/0aa5e119/wGWaxpk16KZtKI-9362.png";
// A shot that is an AD, not a camera move — the tool refuses the latter, so these
// fixtures used to be "slow push-in" and every one of them started failing when the
// ad bar landed. Which is the bar working: that shot rendered worthless live.
// ONE beat, so it fits the default 5s: a video model interpolates rather than cuts, and
// this fixture was two beats until the beat check flagged it. Beat-vs-duration has its
// own describe block below; these tests are about the SUBJECT.
const AD_SHOT = "In an ordinary living room a dog walks over and settles onto the pad, ending with the whole pad in frame.";

/**
 * A supabase test double covering just the reads this path makes: the products
 * row, the assets join, and the signed-url mint. Faked at the CLIENT boundary on
 * purpose — see the file header.
 */
function fakeSupabase({ products = [], assets = [] } = {}) {
  return {
    from(table) {
      const q = {
        _table: table,
        select() { return q; },
        eq() { return q; },
        in() { return q; },
        order() { return Promise.resolve({ data: table === "assets" ? assets : products }); },
        maybeSingle() { return Promise.resolve({ data: products[0] || null }); },
        ilike() { return q; },
        limit() { return Promise.resolve({ data: products }); },
        then(res) { return Promise.resolve({ data: products }).then(res); },
      };
      return q;
    },
    storage: {
      from: () => ({
        createSignedUrl: (path) =>
          Promise.resolve({ data: path === PAD_PATH ? { signedUrl: SIGNED } : null }),
      }),
    },
  };
}

const withPhoto = () =>
  fakeSupabase({
    products: [{ id: PAD_ID, title: "Ellie Pad", description: "washable pet pad" }],
    assets: [{ product_id: PAD_ID, storage_path: PAD_PATH, sort_order: 0 }],
  });

function toolFor(supabase) {
  const conversation = { metadata: {} };
  // persistChatDrafts reads the row back, then writes; both go through `from`.
  const withConvo = {
    ...supabase,
    from(table) {
      if (table !== "conversations") return supabase.from(table);
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: () => Promise.resolve({ data: { metadata: conversation.metadata } }),
        update: (row) => {
          conversation.metadata = row.metadata;
          return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
        },
      };
      return q;
    },
  };
  return {
    tool: createGenerateReelTool({
      supabase: withConvo,
      userId: USER,
      conversationId: "convo-1",
      conversation,
    }),
    conversation,
  };
}

const draftOf = (conversation) => conversation.metadata?.image_prompt_drafts?.drafts?.[0];

beforeEach(() => vi.clearAllMocks());

describe("naming a product resolves its real photo", () => {
  // The regression for (2). Before the fix this returned "no photo to animate"
  // for a product that plainly had one.
  it("drafts a shot for a product that has a photo", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    const out = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: AD_SHOT }),
    );
    expect(out.error).toBeUndefined();
    expect(draftOf(conversation)).toBeTruthy();
  });

  it("animates the CATALOG photo, not a url the model supplied", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    await tool.execute({ product_id: PAD_ID, image_url: STALE, motion_prompt: AD_SHOT });
    expect(draftOf(conversation).source_image_url).toBe(SIGNED);
  });

  it("records which product the clip is of, so the render cannot drift off it", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    await tool.execute({ product_id: PAD_ID, motion_prompt: AD_SHOT });
    expect(draftOf(conversation).product_ids).toEqual([PAD_ID]);
  });

  // The model types a name as often as a uuid — "Ellie Pad", or the @-mention
  // token. A name looked up as an id resolves to nothing.
  it("accepts the product's NAME where an id is expected", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    const out = JSON.parse(
      await tool.execute({ product_id: "Ellie Pad", motion_prompt: AD_SHOT }),
    );
    expect(out.error).toBeUndefined();
    expect(draftOf(conversation).source_image_url).toBe(SIGNED);
  });

  it("names the subject in what it reads back, so a wrong subject is visible", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: AD_SHOT }),
    );
    expect(JSON.stringify(out)).toMatch(/Ellie Pad/);
  });
});

describe("when there is genuinely no photo", () => {
  it("says so instead of animating something else", async () => {
    const noAsset = fakeSupabase({
      products: [{ id: PAD_ID, title: "Ellie Pad", description: "" }],
      assets: [],
    });
    const { tool, conversation } = toolFor(noAsset);
    const out = JSON.parse(
      await tool.execute({ product_id: PAD_ID, image_url: STALE, motion_prompt: AD_SHOT }),
    );
    expect(out.error).toMatch(/no photo/i);
    // ⚠️ And it must NOT quietly fall back to the model's url — that is failure (1).
    expect(draftOf(conversation)).toBeUndefined();
  });

  it("refuses a name that matches no product", async () => {
    const { tool } = toolFor(fakeSupabase({ products: [], assets: [] }));
    const out = JSON.parse(
      await tool.execute({ product_id: "Nonexistent Thing", motion_prompt: AD_SHOT }),
    );
    expect(out.error).toBeTruthy();
  });
});

describe("no product named", () => {
  // Animating an ad image the user just generated is legitimate — there is no
  // catalog row to resolve, so the url is all there is.
  it("still allows a plain image_url", async () => {
    const { tool, conversation } = toolFor(fakeSupabase());
    const out = JSON.parse(
      await tool.execute({ image_url: "https://x/generated.png", motion_prompt: AD_SHOT }),
    );
    expect(out.error).toBeUndefined();
    expect(draftOf(conversation).source_image_url).toBe("https://x/generated.png");
  });

  it("needs a frame and a motion direction", async () => {
    const { tool } = toolFor(fakeSupabase());
    const out = JSON.parse(await tool.execute({ motion_prompt: AD_SHOT }));
    expect(out.error).toMatch(/starting frame/i);
  });
});

/**
 * ⚠️ A camera move is not an ad. The first live reel was "slow push-in, soft studio
 * light": it rendered perfectly and was worthless — nothing demonstrated, no words,
 * and the push-in ran past the product so the final frame was abstract fabric.
 * Checked in the TOOL, because the prompt asking nicely is what produced that clip.
 */
describe("refusing to park a shot that is not an ad", () => {
  const SLOP = "slow camera push-in toward the pad, soft studio lighting, calm and minimal";

  it("refuses the slop shot", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(await tool.execute({ product_id: PAD_ID, motion_prompt: SLOP }));
    expect(out.error).toMatch(/not an ad/i);
  });

  it("parks nothing, so the owner is never asked to approve it", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    await tool.execute({ product_id: PAD_ID, motion_prompt: SLOP });
    expect(draftOf(conversation)).toBeUndefined();
  });

  // Not a dead end: the model has to be able to fix it in one more turn.
  it("says what is missing and how to fix each part", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(await tool.execute({ product_id: PAD_ID, motion_prompt: SLOP }));
    expect(out.rewrite.length).toBeGreaterThan(0);
    for (const r of out.rewrite) {
      expect(r.problem).toBeTruthy();
      expect(r.fix).toBeTruthy();
    }
    // And the platform facts, so the rewrite is not a guess.
    expect(out.constraints).toMatch(/14%/);
  });

  // ⚠️ Live, Blot took a rejection, wrote a genuinely better shot, and put it in the
  // CHAT — then asked "want me to render that one?". Nothing was on file, so the user's
  // yes had no draft to render. The rejection has to route back through the TOOL.
  it("sends the model back to the tool rather than to the chat", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(await tool.execute({ product_id: PAD_ID, motion_prompt: SLOP }));
    expect(out.next_step).toMatch(/call generate_reel again/i);
    expect(out.suggestion).toMatch(/not reply to the user/i);
    expect(out.suggestion).toMatch(/not saved|cannot be rendered/i);
  });

  it("says how to clear a beat problem specifically, since rewording will not", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(await tool.execute({
      product_id: PAD_ID,
      motion_prompt: "A dog settles on the pad, then a hand lifts it into the machine.",
      duration: "5",
    }));
    expect(out.suggestion).toMatch(/ONE continuous action/i);
    expect(out.suggestion).toMatch(/duration/i);
  });

  it("accepts the same product once the shot is an ad", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    const out = JSON.parse(await tool.execute({ product_id: PAD_ID, motion_prompt: AD_SHOT }));
    expect(out.error).toBeUndefined();
    expect(draftOf(conversation)).toBeTruthy();
  });
});

/**
 * ⚠️ THE BEAT BUDGET HAS TO SURVIVE THE APPROVAL TURN.
 *
 * Duration is not a style knob, it is how many beats the clip can hold: a video model
 * interpolates rather than cuts, so a two-beat shot rendered in 5s morphs between the
 * beats — which is exactly what smeared a dog into a pet mat live. And the approval
 * turn is told to pass "draft_id and NOTHING else", so a duration that only lives in
 * the tool args is gone by the time it renders and silently becomes 5.
 */
describe("the approved shot renders at the length it was written for", () => {
  const TWO_BEATS = "A dog settles onto the pad in a living room, then a hand lifts it into the washing machine. Ends on the whole pad.";
  const ONE_BEAT = "In a laundry room a hand lowers the pad into the open washing machine drum, the whole pad in frame as it goes.";

  async function draftThenApprove({ duration, motion = ONE_BEAT }) {
    const { tool, conversation } = toolFor(withPhoto());
    const drafted = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: motion, duration }),
    );
    // The approval turn: draft_id and nothing else, exactly as the tool instructs.
    const rendered = JSON.parse(await tool.execute({ draft_id: drafted.draft_id }));
    return { drafted, rendered, conversation };
  }

  it("carries the length the shot was approved at", async () => {
    const { drafted } = await draftThenApprove({ duration: "5" });
    expect(drafted.error).toBeUndefined();
    expect(renderVideo.mock.calls.at(-1)[0].durationSec).toBe(5);
  });

  it("stores the length on the draft, not just in the args", async () => {
    const { conversation } = await draftThenApprove({ duration: "5" });
    expect(draftOf(conversation).duration_sec).toBe(5);
  });

  /**
   * ⚠️ 10s WAS BRIEFLY IMPOSSIBLE HERE, and the reason is worth keeping: a clip that long
   * outran the 290s ceiling inside a 300s route, so Fal rendered and billed a clip the request
   * could never collect. Queuing the render fixed the cause, so the length is back — but the
   * rule it taught stays. An over-long draft is REFUSED, never quietly shortened, because a
   * shot written for two beats and rendered short is the morph.
   */
  it("carries a two-beat shot at the length it was approved at", async () => {
    const { drafted } = await draftThenApprove({ duration: "10", motion: TWO_BEATS });
    expect(drafted.error).toBeUndefined();
    expect(renderVideo.mock.calls.at(-1)[0].durationSec).toBe(10);
  });

  it("refuses a draft past the model's ceiling instead of quietly shortening it", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    const drafted = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5" }),
    );
    // A draft asking for more than the model gives, however it got there.
    const stored = draftOf(conversation);
    stored.duration_sec = 20;
    renderVideo.mockClear();

    const out = JSON.parse(await tool.execute({ draft_id: drafted.draft_id }));
    expect(out.error).toMatch(/tops out at/i);
    // The whole point: nothing was generated, so nothing was billed.
    expect(renderVideo).not.toHaveBeenCalled();
    // And it must not just trim the seconds — the shot has to be rewritten for the beats.
    expect(out.suggestion).toMatch(/do not just trim the seconds/i);
  });

  /**
   * ⚠️ THE WORDS HAVE TO SURVIVE THE APPROVAL TURN TOO, for exactly the same reason as the
   * duration: the approval passes draft_id and NOTHING else, so anything that lives only in
   * the drafting turn's arguments is gone by the time the clip renders.
   *
   * This is not hypothetical. The campaign path burns a hook / proof / ask onto every clip
   * and this tool passed no lines at all, so the analysis-recommended creative came out
   * WORDLESS while the campaign creative for the same product carried text — same renderer,
   * two different ads, decided by which door the user came through.
   */
  it("carries the approved words through to the render", async () => {
    const { tool, conversation } = toolFor(withPhoto());
    const lines = ["Reusable. Washable. Actually stylish.", "Shop NomoHaus"];
    const drafted = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines }),
    );
    // Read back for approval: the owner approves the TEXT, not just the footage.
    expect(drafted.on_screen_text).toEqual(lines);
    expect(draftOf(conversation).lines).toEqual(lines);

    renderVideo.mockClear();
    await tool.execute({ draft_id: drafted.draft_id });
    expect(renderVideo.mock.calls.at(-1)[0].lines).toEqual(lines);
  });

  // ⚠️ The id is the hash of the shot. Hash the frame and motion only, and rewording the
  // hook re-mints the SAME id — mergeChatDrafts treats it as the draft already on file and
  // keeps the OLD words, so "change the hook" appears to work and renders the old text.
  it("gives a words-only change its own draft", async () => {
    const { tool } = toolFor(withPhoto());
    const a = JSON.parse(await tool.execute({
      product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines: ["Hook one"],
    }));
    const b = JSON.parse(await tool.execute({
      product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines: ["Hook two"],
    }));
    expect(b.draft_id).not.toBe(a.draft_id);
  });

  it("still renders a wordless clip when the user just wants a photo animated", async () => {
    const { tool } = toolFor(withPhoto());
    const drafted = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5" }),
    );
    renderVideo.mockClear();
    await tool.execute({ draft_id: drafted.draft_id });
    expect(renderVideo.mock.calls.at(-1)[0].lines).toEqual([]);
  });

  /**
   * ⚠️ THE HAND-OFF, which is where the money is. When Fal's queue is slow the clip outlives
   * this request — already rendering, already reserved against the user's credits. Persisting
   * the handle is the ONLY thing that ever collects it; drop it and we have paid for a clip
   * nobody receives, which is the exact bug the queue was built to remove.
   */
  describe("when the render outlives the turn", () => {
    const handedOff = {
      ok: false, handedOff: true, requestId: "req_live_1",
      slug: "fal-ai/kling-video/o1/reference-to-video", op: "reference_reel",
      reservedSplit: { fromSub: 560, fromRollover: 0, reservationId: "res_9" },
    };

    async function submitAndStall() {
      const { tool, conversation } = toolFor(withPhoto());
      const drafted = JSON.parse(
        await tool.execute({ product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines: ["Shop NomoHaus"] }),
      );
      renderVideo.mockResolvedValueOnce(handedOff);
      const out = JSON.parse(await tool.execute({ draft_id: drafted.draft_id }));
      return { out, conversation };
    }

    it("saves the handle so the clip can be collected", async () => {
      const { conversation } = await submitAndStall();
      const [job] = readVideoJobs(conversation);
      expect(job.request_id).toBe("req_live_1");
      expect(job.status).toBe("rendering");
    });

    it("saves the reservation, or the refund has no pools to return to", async () => {
      const { conversation } = await submitAndStall();
      expect(readVideoJobs(conversation)[0].reserved).toEqual({
        fromSub: 560, fromRollover: 0, reservationId: "res_9",
      });
    });

    it("saves the words, so the collector finishes the ad the owner approved", async () => {
      const { conversation } = await submitAndStall();
      expect(readVideoJobs(conversation)[0].lines).toEqual(["Shop NomoHaus"]);
    });

    it("is reported as still rendering, not as a failure", async () => {
      const { out } = await submitAndStall();
      expect(out.still_rendering).toBe(true);
      expect(out.will_arrive).toBe(true);
      expect(out.error).toBeUndefined();
      // And it must not invite a second paid attempt at the same clip.
      expect(out.say_to_user).toMatch(/Do NOT offer to start it again/);
    });

    // The clip WAS submitted, so approving again would buy a second copy.
    it("stamps the draft as rendered", async () => {
      const { conversation } = await submitAndStall();
      expect(draftOf(conversation).rendered_at).toBeTruthy();
    });
  });

  /**
   * ⚠️ EIGHT PENDING SHOTS IS WHY THE APPROVAL BEAT KEPT BREAKING. Every "change the ending"
   * wrote a new draft and left the old one awaiting a go, and live 2026-08-13 that reached eight
   * near-identical candidates — at which point "Yes, render it." wrote a NINTH instead of
   * rendering, and an earlier turn printed two raw hash ids at the owner asking which they meant.
   *
   * Telling the model to render the newest had already failed twice. So a new take on the same
   * frame RETIRES the older pending ones: there is exactly one thing to say yes to.
   */
  describe("a new take retires the one it replaces", () => {
    async function draftTwice() {
      const { tool, conversation } = toolFor(withPhoto());
      const first = JSON.parse(await tool.execute({
        product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5",
      }));
      const second = JSON.parse(await tool.execute({
        product_id: PAD_ID, duration: "5",
        motion_prompt: "In a laundry room a hand lowers the pad into the open drum, ending as it settles inside.",
      }));
      const drafts = readChatDrafts(conversation);
      return { first, second, drafts, tool };
    }

    it("leaves exactly one shot awaiting a go", async () => {
      const { second, drafts } = await draftTwice();
      const pending = pendingChatDrafts(drafts);
      expect(pending).toHaveLength(1);
      expect(pending[0].id).toBe(second.draft_id);
    });

    it("marks the old one superseded rather than rendered", async () => {
      const { first, drafts } = await draftTwice();
      const old = drafts.find((d) => d.id === first.draft_id);
      expect(old.superseded_at).toBeTruthy();
      // ⚠️ NOT rendered: nothing was generated and nothing was charged for it.
      expect(old.rendered_at).toBeNull();
    });

    it("still renders a superseded draft if the user explicitly names it", async () => {
      // Retiring it removes AMBIGUITY, it does not revoke consent for text they read.
      const { first, tool } = await draftTwice();
      renderVideo.mockClear();
      const out = JSON.parse(await tool.execute({ draft_id: first.draft_id }));
      expect(out.error).toBeUndefined();
      expect(renderVideo).toHaveBeenCalled();
    });

    // A clip of a DIFFERENT frame is a different clip, so it must survive.
    it("does not retire a draft for another frame", async () => {
      const { tool, conversation } = toolFor(withPhoto());
      await tool.execute({ product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5" });
      await tool.execute({
        image_url: "https://sb.example/storage/other.jpg",
        motion_prompt: "In a hallway a hand sets the basket down, ending on the basket.",
        duration: "5",
      });
      expect(pendingChatDrafts(readChatDrafts(conversation))).toHaveLength(2);
    });
  });

  /**
   * ⚠️ THE WORDS ONLY EXIST IN THE BYTES. addLines burns the text into a local buffer and leaves
   * `url` pointing at Fal's ORIGINAL, wordless render. Live 2026-08-13 this path stored from the
   * url alone, so the chat clip came back with no text at all — while the clip SWEPT for the same
   * shot had its words, because the sweeper passed the buffer. Whether an ad had words depended
   * on how busy Fal happened to be.
   */
  it("stores the composed bytes, not the wordless original", async () => {
    const { tool } = toolFor(withPhoto());
    const drafted = JSON.parse(await tool.execute({
      product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines: ["Shop NomoHaus"],
    }));
    const burned = Buffer.from("composed-with-text");
    renderVideo.mockResolvedValueOnce({
      ok: true, url: "https://fal.media/original-no-text.mp4", model: "m",
      buffer: burned, textBurned: true,
    });
    emitGeneratedVideo.mockClear();

    await tool.execute({ draft_id: drafted.draft_id });
    expect(emitGeneratedVideo.mock.calls[0][0].buffer).toBe(burned);
  });

  it("passes no buffer when there was nothing to burn", async () => {
    const { tool } = toolFor(withPhoto());
    const drafted = JSON.parse(await tool.execute({
      product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5",
    }));
    renderVideo.mockResolvedValueOnce({
      ok: true, url: "https://fal.media/c.mp4", model: "m", textBurned: false,
    });
    emitGeneratedVideo.mockClear();

    await tool.execute({ draft_id: drafted.draft_id });
    expect(emitGeneratedVideo.mock.calls[0][0].buffer).toBeUndefined();
  });

  /**
   * ⚠️ THE LOOP THAT OUTLASTED FOUR ROUNDS OF PROMPT INSTRUCTIONS. "Yes, render it." → the model
   * calls this tool with no draft_id → an IDENTICAL draft → "Nothing's been generated yet, shall I
   * render it?" → forever. The tool description forbade it, the awaiting-a-go block forbade it,
   * and neither held, so the correction is delivered by the tool at the moment of the mistake.
   */
  describe("re-writing a shot that is already awaiting a go", () => {
    async function draftTwiceIdentically() {
      const { tool, conversation } = toolFor(withPhoto());
      const args = { product_id: PAD_ID, motion_prompt: ONE_BEAT, duration: "5", lines: ["Shop NomoHaus"] };
      const first = JSON.parse(await tool.execute(args));
      const again = JSON.parse(await tool.execute(args));
      return { first, again, conversation, tool };
    }

    it("does not present it as a fresh draft", async () => {
      const { again } = await draftTwiceIdentically();
      expect(again.not_a_new_draft).toBe(true);
      expect(again.drafted).toBeUndefined();
    });

    it("hands back the id so an approval can render THIS turn", async () => {
      const { first, again } = await draftTwiceIdentically();
      expect(again.draft_id).toBe(first.draft_id);
      expect(again.say_to_user).toMatch(/call generate_reel again NOW/);
    });

    it("forbids asking the same question twice", async () => {
      const { again } = await draftTwiceIdentically();
      expect(again.say_to_user).toMatch(/do NOT ask a second time/i);
    });

    /**
     * ⚠️ IT MUST NOT AUTO-RENDER. The owner may only have asked to see the shot again, and the
     * whole point of this gate is that nothing generates without their word.
     */
    it("still generates nothing", async () => {
      renderVideo.mockClear();
      await draftTwiceIdentically();
      expect(renderVideo).not.toHaveBeenCalled();
    });

    it("leaves the draft pending, exactly once", async () => {
      const { conversation } = await draftTwiceIdentically();
      expect(pendingChatDrafts(readChatDrafts(conversation))).toHaveLength(1);
    });
  });

  it("offers both beat budgets, since a queued render can take its time", () => {
    const { tool } = toolFor(withPhoto());
    const duration = tool.inputSchema.shape.duration;
    expect(duration.safeParse("5").success).toBe(true);
    expect(duration.safeParse("10").success).toBe(true);
    // Still a closed set — an arbitrary length is not a beat budget.
    expect(duration.safeParse("30").success).toBe(false);
  });

  it("refuses two beats at 5s in the first place", async () => {
    const { tool } = toolFor(withPhoto());
    const out = JSON.parse(
      await tool.execute({ product_id: PAD_ID, motion_prompt: TWO_BEATS, duration: "5" }),
    );
    expect(out.error).toMatch(/not an ad/i);
    // Either fix is legitimate now: cut a beat, or buy the second one with 10s.
    expect(out.suggestion).toMatch(/ONE continuous action/i);
    expect(out.suggestion).toMatch(/duration/i);
  });
});
