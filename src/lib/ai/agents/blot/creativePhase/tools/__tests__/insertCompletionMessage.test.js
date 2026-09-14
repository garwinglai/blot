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

async function messageFor({ filled, requested, outOfCredits = false, canceled = false }) {
  const { supabase, inserted } = makeSupabase();
  await insertCompletionMessage({ supabase, planId: "p1", filled, requested, outOfCredits, canceled });
  return inserted[0]?.content || "";
}

describe("insertCompletionMessage — honest about partial failures, never hides them", () => {
  // The owner pressed Stop. The unbuilt ads are their decision, not a defect —
  // "hit a snag" or "try again" here sends them hunting for a problem.
  it("canceled with ads built → says stopped, keeps what landed, no failure framing", async () => {
    const msg = await messageFor({ filled: 2, requested: 3, canceled: true });
    expect(msg).toMatch(/^Stopped\./);
    expect(msg).toMatch(/built 2 ads/i);
    expect(msg).not.toMatch(/snag|couldn't|hiccup/i);
  });

  it("canceled with nothing built → says nothing was built and that it wasn't charged", async () => {
    const msg = await messageFor({ filled: 0, requested: 3, canceled: true });
    expect(msg).toMatch(/Stopped, nothing was built/i);
    expect(msg).toMatch(/weren't charged/i);
    // Must not fall through to the "I couldn't build the ads" failure copy.
    expect(msg).not.toMatch(/couldn't build/i);
  });

  it("cancel wins over the out-of-credits copy when both are set", async () => {
    const msg = await messageFor({ filled: 1, requested: 3, outOfCredits: true, canceled: true });
    expect(msg).toMatch(/^Stopped\./);
    expect(msg).not.toMatch(/ran out of credits/i);
  });

  it("all built → plain done", async () => {
    const msg = await messageFor({ filled: 3, requested: 3 });
    expect(msg).toMatch(/^Your 3 ads are ready/);
    expect(msg).toMatch(/click Review, then Launch as Drafts in Meta/);
    expect(msg).not.toMatch(/snag|couldn't/i);
  });

  it("partial → states X of N, frames it as a generation snag (not a quality call), offers retry", async () => {
    const msg = await messageFor({ filled: 2, requested: 3 });
    expect(msg).toMatch(/built 2 of 3/i);
    expect(msg).toMatch(/snag while generating/i);
    // No quality-judge framing — a left-open box is a generation failure now.
    expect(msg).not.toMatch(/weak/i);
    expect(msg).toMatch(/try again/i);
  });

  it("none built → honest generation hiccup, offers retry, never claims success", async () => {
    const msg = await messageFor({ filled: 0, requested: 3 });
    expect(msg).toMatch(/couldn't build the ads/i);
    expect(msg).toMatch(/nothing to do with your product/i);
    expect(msg).not.toMatch(/weak/i);
    expect(msg).toMatch(/try again/i);
  });

  it("without a requested count, does not fabricate a failure", async () => {
    const msg = await messageFor({ filled: 2, requested: null });
    expect(msg).toMatch(/^Your 2 ads are ready/);
  });

  it("reads as one sentence about one ad when only one was built", async () => {
    // ⚠️ `they're` was hardcoded while the noun went singular, so a one-ad build
    // read "the 1 ad ... they're" — broken grammar in the one sentence whose whole
    // job is to say the build worked. Live 2026-09-09.
    const msg = await messageFor({ filled: 1, requested: 1 });
    expect(msg).toMatch(/^Your 1 ad is ready, and it's in the editor/);
    expect(msg).not.toMatch(/\bthey're\b|\bthey look\b|\bany ad\b/);
  });
});

// Running out of credits is not a "snag" — it has a specific cause and a
// specific fix, and it used to read as a mystery failure. The two facts the
// owner needs: the finished ads are theirs, and the unfinished ones cost
// nothing (a refused generation is refunded at the source, see fal/run.js).
describe("insertCompletionMessage — out of credits", () => {
  it("names the real reason instead of calling it a snag", async () => {
    const msg = await messageFor({ filled: 2, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/ran out of credits/i);
    expect(msg).not.toMatch(/snag/i);
  });

  it("confirms the finished ads are saved", async () => {
    const msg = await messageFor({ filled: 2, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/built 2 of 4 ads/i);
    expect(msg).toMatch(/saved in the editor/i);
  });

  it("says they weren't charged for what didn't generate", async () => {
    const msg = await messageFor({ filled: 2, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/weren't charged/i);
  });

  it("gives the fix — add credits, then retry", async () => {
    const msg = await messageFor({ filled: 2, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/add credits/i);
    expect(msg).toMatch(/try again/i);
  });

  it("reads cleanly when nothing was built at all", async () => {
    const msg = await messageFor({ filled: 0, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/ran out of credits/i);
    expect(msg).not.toMatch(/built 0/);
    expect(msg).not.toMatch(/saved in the editor/i);
  });

  it("singularizes a single failed ad", async () => {
    const msg = await messageFor({ filled: 3, requested: 4, outOfCredits: true });
    expect(msg).toMatch(/for the ad that didn't generate/i);
  });
});
