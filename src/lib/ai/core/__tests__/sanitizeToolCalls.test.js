import { describe, it, expect } from "vitest";
import { repairToolInput, sanitizeOutgoingMessages } from "../sanitizeToolCalls";

describe("repairToolInput", () => {
  it("passes a plain object through untouched", () => {
    const input = { ad_count: 2 };
    const result = repairToolInput(input);
    expect(result).toEqual({ ok: true, input });
    expect(result.input).toBe(input);
  });

  it("parses a JSON string the SDK never got to parse", () => {
    expect(repairToolInput('{"ad_count":2}')).toEqual({ ok: true, input: { ad_count: 2 } });
  });

  it("reads an empty string as a no-argument call", () => {
    expect(repairToolInput("")).toEqual({ ok: true, input: {} });
    expect(repairToolInput("   ")).toEqual({ ok: true, input: {} });
  });

  it("reads null/undefined as a no-argument call", () => {
    expect(repairToolInput(null)).toEqual({ ok: true, input: {} });
    expect(repairToolInput(undefined)).toEqual({ ok: true, input: {} });
  });

  it("gives up on truncated JSON rather than guessing the missing half", () => {
    expect(repairToolInput('{"angles":[{"name":"Custom ide')).toEqual({ ok: false });
  });

  it("rejects a JSON array — the API wants an object, not any JSON value", () => {
    expect(repairToolInput("[1,2,3]")).toEqual({ ok: false });
    expect(repairToolInput([1, 2, 3])).toEqual({ ok: false });
  });
});

describe("sanitizeOutgoingMessages", () => {
  it("leaves a clean conversation identical", () => {
    const messages = [
      { role: "user", content: "Build it." },
      {
        role: "assistant",
        content: [
          { type: "text", text: "Building your campaign now." },
          { type: "tool-call", toolCallId: "c1", toolName: "confirm_ad_scenes", input: { ad_index: 0 } },
        ],
      },
      { role: "tool", content: [{ type: "tool-result", toolCallId: "c1", output: "ok" }] },
    ];
    const result = sanitizeOutgoingMessages(messages);
    expect(result.messages).toEqual(messages);
    expect(result.repaired).toEqual([]);
    expect(result.dropped).toEqual([]);
  });

  it("repairs a string input in place and reports it", () => {
    const { messages, repaired, dropped } = sanitizeOutgoingMessages([
      {
        role: "assistant",
        content: [
          { type: "tool-call", toolCallId: "c1", toolName: "build_campaign", input: '{"ad_count":2}' },
        ],
      },
    ]);
    expect(messages[0].content[0].input).toEqual({ ad_count: 2 });
    expect(repaired).toEqual(["build_campaign"]);
    expect(dropped).toEqual([]);
  });

  // The live failure, 2026-08-13: unparseable input on the step after
  // confirm_ad_scenes 400'd every remaining step of the turn.
  it("drops an unrepairable call so the request stays legal", () => {
    const { messages, dropped } = sanitizeOutgoingMessages([
      { role: "user", content: "Build it." },
      {
        role: "assistant",
        content: [
          { type: "text", text: "Your campaign is live." },
          { type: "tool-call", toolCallId: "bad", toolName: "build_campaign", input: '{"angles":[{' },
        ],
      },
    ]);
    expect(dropped).toEqual(["build_campaign"]);
    expect(messages[1].content).toEqual([{ type: "text", text: "Your campaign is live." }]);
  });

  it("drops the orphaned tool-result too, since an unmatched result is its own 400", () => {
    const { messages } = sanitizeOutgoingMessages([
      {
        role: "assistant",
        content: [{ type: "tool-call", toolCallId: "bad", toolName: "t", input: "{oops" }],
      },
      { role: "tool", content: [{ type: "tool-result", toolCallId: "bad", output: "x" }] },
    ]);
    expect(messages).toEqual([]);
  });

  it("keeps the good call when only one of two is broken", () => {
    const { messages, dropped } = sanitizeOutgoingMessages([
      {
        role: "assistant",
        content: [
          { type: "tool-call", toolCallId: "ok", toolName: "good", input: { a: 1 } },
          { type: "tool-call", toolCallId: "bad", toolName: "bad", input: "{" },
        ],
      },
      {
        role: "tool",
        content: [
          { type: "tool-result", toolCallId: "ok", output: "1" },
          { type: "tool-result", toolCallId: "bad", output: "2" },
        ],
      },
    ]);
    expect(dropped).toEqual(["bad"]);
    expect(messages[0].content).toHaveLength(1);
    expect(messages[0].content[0].toolCallId).toBe("ok");
    expect(messages[1].content).toEqual([{ type: "tool-result", toolCallId: "ok", output: "1" }]);
  });

  it("leaves string content messages alone", () => {
    const messages = [{ role: "user", content: "hello" }];
    expect(sanitizeOutgoingMessages(messages).messages).toEqual(messages);
  });
});
