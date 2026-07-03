import { describe, it, expect } from "vitest";
import { insertCompletionMessage } from "../generateRemainingCreatives";

// Minimal supabase double: resolves the plan's conversation_id and captures the
// inserted chat_messages row so we can assert the user-facing content.
function makeSupabase() {
  const inserted = [];
  const supabase = {
    from(table) {
      if (table === "campaign_plans") {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { conversation_id: "conv-1" } }) }) }),
        };
      }
      if (table === "chat_messages") {
        return { insert: async (row) => { inserted.push(row); return { error: null }; } };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  return { supabase, inserted };
}

async function messageFor({ filled, requested }) {
  const { supabase, inserted } = makeSupabase();
  await insertCompletionMessage({ supabase, planId: "p1", filled, requested });
  return inserted[0]?.content || "";
}

describe("insertCompletionMessage — honest about partial failures, never hides degraded output", () => {
  it("all built → plain done", async () => {
    const msg = await messageFor({ filled: 3, requested: 3 });
    expect(msg).toMatch(/^Done — I built the 3 ads/);
    expect(msg).not.toMatch(/didn't come out/i);
  });

  it("partial → states X of N, that the rest were LEFT OPEN not shipped weak, and offers retry", async () => {
    const msg = await messageFor({ filled: 2, requested: 3 });
    expect(msg).toMatch(/built 2 of 3/i);
    expect(msg).toMatch(/left it open rather than ship a weak one/i);
    expect(msg).toMatch(/try again/i);
  });

  it("none built → honest, offers retry, never claims success", async () => {
    const msg = await messageFor({ filled: 0, requested: 3 });
    expect(msg).toMatch(/couldn't build the ads/i);
    expect(msg).toMatch(/rather leave them empty than fill them with a weak ad/i);
    expect(msg).toMatch(/try again/i);
  });

  it("without a requested count, does not fabricate a failure", async () => {
    const msg = await messageFor({ filled: 2, requested: null });
    expect(msg).toMatch(/^Done — I built the 2 ads/);
  });
});
