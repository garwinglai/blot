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
  // ⚠️ BLOT'S ONLY MEMORY OF DRAFTING. The tool result carrying the draft_id dies at
  // the end of its turn, so without this block a "go" has no id to render and Blot
  // starts over — the same loop the campaign beat shipped once already.
  it("is empty when nothing is pending", () => {
    expect(renderChatDraftsBlock([])).toBe("");
    expect(renderChatDraftsBlock([draft({ rendered_at: "2026-08-11T02:00:00.000Z" })])).toBe("");
  });

  it("hands back the id and routes an approval to it", () => {
    const block = renderChatDraftsBlock([draft()]);
    expect(block).toContain(draftId(PROMPT));
    expect(block).toMatch(/with that draft_id/);
    expect(block).toMatch(/nothing has been generated/i);
  });

  it("routes a change request to a NEW draft, never straight to the model", () => {
    const block = renderChatDraftsBlock([draft()]);
    expect(block).toMatch(/no draft_id/);
    expect(block).toMatch(/Never render a change they have not seen/);
  });

  it("does not dump the prompt back, which invites a re-describe", () => {
    expect(renderChatDraftsBlock([draft()])).not.toContain(PROMPT);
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
