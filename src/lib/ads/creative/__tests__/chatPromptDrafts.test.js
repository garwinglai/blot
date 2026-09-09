/**
 * Chat-path image prompt drafts — the other half of the gate (issue #8).
 *
 * The campaign path has asked permission for every ad since `approved_ad_scenes`.
 * Chat generated on the model's own prompt, so the owner first saw the decision after
 * the credits were spent, and the two doors behaved differently in public.
 */

import { describe, it, expect, vi } from "vitest";
import {
  draftId,
  readChatDrafts,
  pickChatDraft,
  pendingChatDrafts,
  mergeChatDrafts,
  renderChatDraftsBlock,
  persistChatDrafts,
  frameKeyOf,
  CHAT_DRAFTS_KEY,
} from "../chatPromptDrafts";

const PROMPT = "A single Blot campaign card cropped close on a dark desk, headline over a scrim.";
const draft = (over = {}) => ({
  id: draftId(PROMPT),
  prompt: PROMPT,
  summary: "your campaign card, headline over the top",
  intent: "ad",
  created_at: "2026-08-11T00:00:00.000Z",
  rendered_at: null,
  ...over,
});

describe("draftId", () => {
  // ⚠️ CONTENT-ADDRESSED ON PURPOSE. An id minted from the prompt cannot point at any
  // other text, so "render draft X" can never render words the owner did not read.
  it("is stable for the same prompt", () => {
    expect(draftId(PROMPT)).toBe(draftId(PROMPT));
  });

  it("changes when a single word of the prompt changes", () => {
    expect(draftId(PROMPT)).not.toBe(draftId(`${PROMPT} Warmer light.`));
  });

  it("survives a null without throwing", () => {
    expect(typeof draftId(null)).toBe("string");
  });
});

describe("readChatDrafts / pickChatDraft", () => {
  const conv = (drafts) => ({ metadata: { [CHAT_DRAFTS_KEY]: { drafts } } });

  it("is empty for a conversation that has none", () => {
    expect(readChatDrafts({ metadata: {} })).toEqual([]);
    expect(readChatDrafts(null)).toEqual([]);
  });

  it("drops rows with no id or no prompt rather than trusting them", () => {
    const list = readChatDrafts(conv([draft(), { id: "x" }, { prompt: "y" }]));
    expect(list).toHaveLength(1);
  });

  // ⚠️ NEVER "the most recent one". A wrong-but-plausible fallback is how a user ends
  // up paying for a picture they never read.
  it("returns null for an unknown id instead of guessing", () => {
    const list = readChatDrafts(conv([draft()]));
    expect(pickChatDraft(list, "nope")).toBeNull();
    expect(pickChatDraft(list, null)).toBeNull();
  });

  it("finds the draft by its id", () => {
    const list = readChatDrafts(conv([draft()]));
    expect(pickChatDraft(list, draftId(PROMPT))?.prompt).toBe(PROMPT);
  });

  it("counts only drafts that have not been rendered as pending", () => {
    const list = readChatDrafts(conv([
      draft(),
      draft({ id: "other1234567", prompt: "another", rendered_at: "2026-08-11T01:00:00.000Z" }),
    ]));
    expect(pendingChatDrafts(list).map((d) => d.id)).toEqual([draftId(PROMPT)]);
  });
});

describe("mergeChatDrafts", () => {
  it("adds a new draft", () => {
    const { merged, changed } = mergeChatDrafts([], [draft()]);
    expect(changed).toBe(true);
    expect(merged).toHaveLength(1);
  });

  it("reports no change when the same unrendered draft is re-sent", () => {
    expect(mergeChatDrafts([draft()], [draft()]).changed).toBe(false);
  });

  // The rendered stamp is the one field that ever moves, so it MUST count as a change
  // — the campaign path lost approvals for exactly this reason.
  it("treats the rendered stamp as a change", () => {
    const { merged, changed } = mergeChatDrafts(
      [draft()],
      [draft({ rendered_at: "2026-08-11T02:00:00.000Z" })],
    );
    expect(changed).toBe(true);
    expect(merged[0].rendered_at).toBe("2026-08-11T02:00:00.000Z");
  });

  it("keeps the original created_at when re-writing a draft", () => {
    const { merged } = mergeChatDrafts(
      [draft()],
      [draft({ created_at: "2026-08-11T09:00:00.000Z", rendered_at: "2026-08-11T09:00:00.000Z" })],
    );
    expect(merged[0].created_at).toBe("2026-08-11T00:00:00.000Z");
  });

  it("keeps the NEWEST drafts when the cap is hit", () => {
    const many = Array.from({ length: 20 }, (_, i) => draft({ id: `id${i}`.padEnd(6, "0"), prompt: `p${i}` }));
    const { merged } = mergeChatDrafts([], many);
    expect(merged).toHaveLength(12);
    expect(merged.at(-1).prompt).toBe("p19");
  });
});

describe("renderChatDraftsBlock", () => {
  // ⚠️ VIDEO ONLY since 2026-09-08. Stills no longer draft — generate_ad renders on
  // the turn the owner picks an angle — so `clip` is the draft that still exists.
  const clip = (over = {}) => draft({ intent: "video", ...over });

  // ⚠️ BLOT'S ONLY MEMORY OF DRAFTING. The tool result carrying the draft_id dies at
  // the end of its turn, so without this block a "go" has no id to render and Blot
  // starts over — the same loop the campaign beat shipped once already.
  it("is empty when nothing is pending", () => {
    expect(renderChatDraftsBlock([])).toBe("");
    expect(renderChatDraftsBlock([clip({ rendered_at: "2026-08-11T02:00:00.000Z" })])).toBe("");
  });

  // ⚠️ A conversation that was mid-flight when the still gate was removed keeps its
  // pending image draft in metadata forever — nothing renders it, so nothing marks it
  // spent. Rendered, this block would tell Blot to answer "go" with a draft_id that
  // generate_ad no longer accepts: the never-renders loop, pointed the other way.
  it("ignores a pending IMAGE draft left over from the old gate", () => {
    expect(renderChatDraftsBlock([draft({ intent: "ad" })])).toBe("");
    // ...and a leftover image draft must not suppress a real pending clip either.
    const block = renderChatDraftsBlock([draft({ intent: "ad" }), clip({ id: "cccccc", prompt: "a clip" })]);
    expect(block).toMatch(/VIDEO SHOTS/);
    expect(block).not.toMatch(/IMAGE PROMPTS/);
  });

  it("hands back the id and routes an approval to it", () => {
    const block = renderChatDraftsBlock([clip()]);
    expect(block).toContain(draftId(PROMPT));
    expect(block).toMatch(/with that draft_id/);
    expect(block).toMatch(/nothing has been generated/i);
  });

  it("routes a change request to a NEW draft, never straight to the model", () => {
    const block = renderChatDraftsBlock([clip()]);
    expect(block).toMatch(/no draft_id/);
    expect(block).toMatch(/Never render a change they have not seen/);
  });

  // ⚠️ SAME PRINCIPLE AS THE PROMPT ITSELF, one level down. The block ends with
  // "Do NOT describe the picture to them again" — and used to list the summary
  // right above it. With one draft pending there is nothing to tell apart, so that
  // summary is not memory, it is a script. Live 2026-08-13 the model read it back:
  // "Generate it." was answered by narrating the same shot again and asking for
  // approval a second time.
  it("withholds the summary when there is only one draft to mean", () => {
    const block = renderChatDraftsBlock([clip({ summary: "a laptop on an oak desk" })]);
    expect(block).not.toContain("a laptop on an oak desk");
    expect(block).toMatch(/Do NOT describe the clip to them again/);
  });

  // With several pending it earns its place: the model has to say which is which,
  // and the alternative is printing raw hash ids at a person.
  it("carries summaries once there is something to disambiguate", () => {
    const block = renderChatDraftsBlock([
      clip({ id: "aaaaaa", prompt: "first shot", summary: "a laptop on an oak desk" }),
      clip({ id: "bbbbbb", prompt: "second shot", summary: "a phone in a hand" }),
    ]);
    expect(block).toContain("a laptop on an oak desk");
    expect(block).toContain("a phone in a hand");
    expect(block).toMatch(/MOST RECENT/);
  });

  it("does not dump the prompt back, which invites a re-describe", () => {
    expect(renderChatDraftsBlock([clip()])).not.toContain(PROMPT);
  });

  /**
   * ⚠️ THE HASH-PICKING FAILURE, live 2026-08-12. Two near-identical clips were pending
   * and "Yes. Render that exact shot now." made Blot stop and print both RAW IDS at the
   * owner — "Draft 374d187ae0f1 / Draft b3d1a610212d ... Pick one" — about shots that
   * looked the same and of which they had only ever been shown one.
   */
  describe("two pending drafts", () => {
    const older = draft({ intent: "video", summary: "Ellie Pad on a bright floor" });
    const newer = {
      ...draft({ intent: "video", summary: "Ellie Pad on a warm floor" }),
      id: draftId(`${PROMPT} v2`),
      prompt: `${PROMPT} v2`,
      created_at: "2026-08-11T00:05:00.000Z",
    };
    const block = renderChatDraftsBlock([older, newer]);

    it("breaks the tie on the newest rather than asking the user", () => {
      expect(block).toMatch(/MOST RECENT/);
      expect(block).toMatch(/Do NOT ask the user which clip they meant/);
    });

    it("marks WHICH one is newest, since the ids are meaningless to read", () => {
      const marked = block.split("\n").find((l) => l.includes("MOST RECENT"));
      expect(marked).toContain(newer.id);
      expect(marked).not.toContain(older.id);
    });

    it("forbids showing an id to the user at all", () => {
      expect(block).toMatch(/NEVER show a draft_id to the user/);
      expect(block).toMatch(/describe them in plain words/);
    });

    // With one draft there is no tie, so the tie-breaker must not appear and imply one.
    it("stays quiet about ties when only one is pending", () => {
      const single = renderChatDraftsBlock([older]);
      expect(single).not.toMatch(/MOST RECENT/);
      expect(single).not.toMatch(/Do NOT ask the user which/);
      // The id rule still applies — one draft is exactly when it leaked into chat.
      expect(single).toMatch(/NEVER show a draft_id to the user/);
    });
  });
});

describe("persistChatDrafts", () => {
  const clientFor = (metadata, { readErr = null, writeErr = null } = {}) => {
    const update = vi.fn(() => ({
      eq: () => ({ eq: () => Promise.resolve({ error: writeErr }) }),
    }));
    return {
      update,
      client: {
        from: () => ({
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: () => Promise.resolve({ data: readErr ? null : { metadata }, error: readErr }) }),
            }),
          }),
          update,
        }),
      },
    };
  };

  const args = (client, conversation = { metadata: {} }) => ({
    supabase: client, userId: "u1", conversationId: "c1", conversation, drafts: [draft()],
  });

  it("writes the draft and mirrors it onto the in-memory conversation", async () => {
    const { client, update } = clientFor({});
    const conversation = { metadata: {} };
    const res = await persistChatDrafts(args(client, conversation));
    expect(res.persisted).toBe(true);
    expect(update).toHaveBeenCalled();
    expect(readChatDrafts(conversation)).toHaveLength(1);
  });

  // Same contract as persistSharedAssetIds: touch ONLY this key.
  it("leaves other metadata keys untouched", async () => {
    const { client, update } = clientFor({ intake_state: { step: "budget" } });
    await persistChatDrafts(args(client));
    expect(update.mock.calls[0][0].metadata.intake_state).toEqual({ step: "budget" });
  });

  it("reports a failed read without throwing", async () => {
    const { client } = clientFor({}, { readErr: new Error("nope") });
    expect((await persistChatDrafts(args(client))).persisted).toBe(false);
  });

  it("reports a failed write without throwing", async () => {
    const { client } = clientFor({}, { writeErr: new Error("nope") });
    expect((await persistChatDrafts(args(client))).persisted).toBe(false);
  });

  it("skips cleanly with no drafts or no auth", async () => {
    const { client } = clientFor({});
    expect((await persistChatDrafts({ ...args(client), drafts: [] })).persisted).toBe(false);
    expect((await persistChatDrafts({ ...args(client), userId: null })).persisted).toBe(false);
  });
});

/**
 * ⚠️ THE ROTATING TOKEN. A product photo is re-signed on every resolve, so two drafts of the
 * SAME photo carry different urls. Keying "is this the same clip, redrafted" on the url meant
 * nothing ever matched: live 2026-08-13 NINE near-identical shots sat pending and every "go"
 * wrote a tenth instead of rendering. This file's own rule, two hundred lines up, is "Ids, never
 * urls: signed urls rotate".
 */
describe("frameKeyOf", () => {
  const signed = (iat) => `https://sb.example/storage/v1/object/sign/assets/u1/pad.jpg?token=abc.${iat}`;

  it("is stable across a re-signed url when there is a product", () => {
    const a = { product_ids: ["prod-1"], source_image_url: signed(1) };
    const b = { product_ids: ["prod-1"], source_image_url: signed(2) };
    expect(frameKeyOf(a)).toBe(frameKeyOf(b));
  });

  it("is stable across a re-signed url with no product, by dropping the query", () => {
    expect(frameKeyOf({ source_image_url: signed(1) }))
      .toBe(frameKeyOf({ source_image_url: signed(999) }));
  });

  it("separates different products", () => {
    expect(frameKeyOf({ product_ids: ["prod-1"] })).not.toBe(frameKeyOf({ product_ids: ["prod-2"] }));
  });

  it("separates different frames", () => {
    expect(frameKeyOf({ source_image_url: "https://x/a.jpg" }))
      .not.toBe(frameKeyOf({ source_image_url: "https://x/b.jpg" }));
  });

  it("is null when there is nothing to key on, so nothing is retired by accident", () => {
    expect(frameKeyOf({})).toBeNull();
    expect(frameKeyOf(null)).toBeNull();
  });
});
