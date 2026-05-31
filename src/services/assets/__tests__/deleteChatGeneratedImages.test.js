import { describe, it, expect, vi } from "vitest";
import { deleteChatGeneratedImages, chatGeneratedPrefix } from "../persistGeneratedImage";

/**
 * Build a fake supabase storage whose list() returns `files` and whose remove()
 * records the paths it was asked to delete.
 */
function makeSupabase({ files = [], listError = null, removeError = null } = {}) {
  const removeCalls = [];
  return {
    removeCalls,
    storage: {
      from: () => ({
        list: vi.fn().mockResolvedValue({ data: files, error: listError }),
        remove: vi.fn().mockImplementation((paths) => {
          removeCalls.push(paths);
          return Promise.resolve({ error: removeError });
        }),
      }),
    },
  };
}

const USER = "user-1";
const CONV = "conv-9";

describe("deleteChatGeneratedImages", () => {
  it("removes every chat-scoped object for the conversation", async () => {
    const sb = makeSupabase({ files: [{ name: "a.png" }, { name: "b.png" }] });
    const n = await deleteChatGeneratedImages({ supabase: sb, userId: USER, conversationId: CONV });
    expect(n).toBe(2);
    expect(sb.removeCalls).toHaveLength(1);
    expect(sb.removeCalls[0]).toEqual([
      `${USER}/chat-generated/${CONV}/a.png`,
      `${USER}/chat-generated/${CONV}/b.png`,
    ]);
  });

  it("only ever targets the chat-generated prefix — saved assets (other prefixes) survive", async () => {
    const sb = makeSupabase({ files: [{ name: "x.png" }] });
    await deleteChatGeneratedImages({ supabase: sb, userId: USER, conversationId: CONV });
    const prefix = chatGeneratedPrefix(USER, CONV);
    // Every path handed to remove() is under the conversation's chat-generated
    // prefix. Saved library assets live at `${USER}/{ts}_file` — never matched.
    for (const path of sb.removeCalls.flat()) {
      expect(path.startsWith(`${prefix}/`)).toBe(true);
    }
  });

  it("no-ops (removes nothing) when the prefix is empty", async () => {
    const sb = makeSupabase({ files: [] });
    const n = await deleteChatGeneratedImages({ supabase: sb, userId: USER, conversationId: CONV });
    expect(n).toBe(0);
    expect(sb.removeCalls).toHaveLength(0);
  });

  it("is best-effort: returns 0 on a list error, never throws", async () => {
    const sb = makeSupabase({ listError: { message: "boom" } });
    const n = await deleteChatGeneratedImages({ supabase: sb, userId: USER, conversationId: CONV });
    expect(n).toBe(0);
    expect(sb.removeCalls).toHaveLength(0);
  });

  it("returns 0 on missing args", async () => {
    expect(await deleteChatGeneratedImages({ supabase: null, userId: USER, conversationId: CONV })).toBe(0);
    expect(await deleteChatGeneratedImages({ supabase: {}, userId: null, conversationId: CONV })).toBe(0);
  });
});
