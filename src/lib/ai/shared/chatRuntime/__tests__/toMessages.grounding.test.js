import { describe, it, expect } from "vitest";
import { toMessages } from "../constants";

describe("toMessages grounding injection", () => {
  const history = [
    { role: "user", content: "add an ad set" },
    { role: "assistant", content: "Done, you now have 2 ad sets." },
  ];

  it("appends the plain user message when no grounding block is given", () => {
    const msgs = toMessages(history, "how many ad sets do I have?");
    const last = msgs[msgs.length - 1];
    expect(last.role).toBe("user");
    expect(last.content).toBe("how many ad sets do I have?");
  });

  it("prepends the grounding block to the LAST user message so recency wins", () => {
    const block = "[CURRENT PLAN STRUCTURE]\nAd sets: 1";
    const msgs = toMessages(history, "how many ad sets do I have?", block);
    const last = msgs[msgs.length - 1];
    expect(last.role).toBe("user");
    // The live state leads, the user's question trails — the block is the last
    // authoritative context the model reads before answering.
    expect(last.content.startsWith(block)).toBe(true);
    expect(last.content).toContain("how many ad sets do I have?");
    expect(last.content.indexOf(block)).toBeLessThan(
      last.content.indexOf("how many ad sets do I have?")
    );
  });

  it("does not inject when the grounding block is empty or whitespace", () => {
    const msgs = toMessages(history, "hi", "   ");
    expect(msgs[msgs.length - 1].content).toBe("hi");
  });

  it("only touches the final user turn, leaving history intact", () => {
    const block = "[CURRENT PLAN STRUCTURE]\nAd sets: 1";
    const msgs = toMessages(history, "q", block);
    expect(msgs[0].content).toBe("add an ad set");
    expect(msgs[1].content).toBe("Done, you now have 2 ad sets.");
    expect(msgs).toHaveLength(3);
  });
});
