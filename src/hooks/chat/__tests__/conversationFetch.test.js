import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchConversation, isMissingConversation } from "../conversationFetch";

const origFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = origFetch;
});

function mockFetch(res) {
  globalThis.fetch = vi.fn(async () => res);
}

describe("fetchConversation", () => {
  it("returns the parsed body on success", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ messages: [{ id: "m1" }] }) });
    await expect(fetchConversation("/api/conversations/c1")).resolves.toEqual({
      messages: [{ id: "m1" }],
    });
  });

  // ⚠️ THE DEAD END. The route answers a missing conversation with 404 and a
  // body of { error: "Conversation not found" }. Parsed as data, that is a
  // successful result with no `messages`, so useChat's sync effect bails every
  // render and the panel sits on an empty chat with no error and no retry.
  it("throws instead of handing a 404 body back as data", async () => {
    mockFetch({
      ok: false,
      status: 404,
      json: async () => ({ error: "Conversation not found" }),
    });
    await expect(fetchConversation("/api/conversations/gone")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("carries the status so the caller can tell gone from hiccuped", async () => {
    mockFetch({ ok: false, status: 500, json: async () => ({}) });
    await expect(fetchConversation("/api/conversations/c1")).rejects.toMatchObject({
      status: 500,
    });
  });
});

describe("isMissingConversation", () => {
  it("treats 404 as an id that will never resolve", () => {
    expect(isMissingConversation({ status: 404 })).toBe(true);
  });

  it("treats 403 the same — someone else's conversation is gone for this user", () => {
    expect(isMissingConversation({ status: 403 })).toBe(true);
  });

  // Dropping someone into a new chat because the server blinked would throw
  // away the conversation they were reading. Only a bad id earns that.
  it("leaves a server error to SWR's retry rather than discarding the chat", () => {
    expect(isMissingConversation({ status: 500 })).toBe(false);
    expect(isMissingConversation({ status: 502 })).toBe(false);
  });

  it("is false for a network error with no status at all", () => {
    expect(isMissingConversation(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("is false when nothing failed", () => {
    expect(isMissingConversation(null)).toBe(false);
    expect(isMissingConversation(undefined)).toBe(false);
  });
});
