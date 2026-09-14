/**
 * runBlot streaming smoke test.
 *
 * Mocks chatStreamUnified to yield a known sequence, captures controller
 * writes, asserts on SSE event shape + ordering. Verifies the yield→SSE
 * translation layer end-to-end without hitting the LLM.
 *
 * Not a substitute for the live-LLM eval harness (which validates prompt +
 * tool selection); this test pins the streaming protocol so SSE-shape
 * regressions are caught in CI.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// chatStreamUnified is mocked per-test; defaults yields the simplest possible
// success sequence so smoke tests that don't care about specifics still pass.
const mockGen = vi.fn();
vi.mock("@/lib/ai/shared/chatRuntime/chatStreamUnified", () => ({
  chatStreamUnified: (...args) => mockGen(...args),
}));

// Tool/prompt composition pulls in DB-dependent factories. Stub to {} / "".
vi.mock("../simple/buildSimpleTools", () => ({ buildSimpleTools: () => ({}) }));
vi.mock("../simple/buildSimpleCreativeTools", () => ({ buildSimpleCreativeTools: () => ({}) }));
vi.mock("../simple/buildSimplePrompt", () => ({
  buildSimplePrompt: () => "",
  buildSimplePromptParts: () => ({ stable: "", volatile: "" }),
}));
vi.mock("../simple/buildSimpleCreativePrompt", () => ({ buildSimpleCreativePrompt: () => "" }));

import { runBlot } from "../runBlot";

/** Build a minimal generator that yields a sequence and ends with a done event. */
function makeStream(seq) {
  return (async function* () {
    for (const ev of seq) yield ev;
  })();
}

/** Capture SSE event writes against a fake controller. */
function makeFakeController() {
  const events = [];
  let closed = false;
  const encoder = new TextEncoder();
  const controller = {
    enqueue(data) {
      if (closed) throw new Error("controller closed");
      const text = data instanceof Uint8Array ? new TextDecoder().decode(data) : data;
      // SSE frames are "data: <json>\n\n" — extract the JSON payload.
      for (const line of text.split("\n\n")) {
        const trimmed = line.replace(/^data: /, "").trim();
        if (!trimmed) continue;
        try {
          events.push(JSON.parse(trimmed));
        } catch {
          events.push({ __raw: trimmed });
        }
      }
    },
    close() {
      closed = true;
    },
  };
  return { controller, encoder, events, isClosed: () => closed };
}

/**
 * Minimal Supabase mock. The builder is chainable AND thenable so it works
 * for both terminal `await builder.eq(...)` and chained `builder.eq().single()`.
 * runBlot uses three shapes:
 *   - from(...).insert({...}).select().single()   (assistant message)
 *   - from(...).select("metadata").eq(...).single()  (freshConv lookup)
 *   - from(...).update({...}).eq(...)             (conversation update)
 */
function makeFakeSupabase(singleResult = { data: { id: "row-1" }, error: null }) {
  function makeBuilder() {
    const b = {};
    // Echo the inserted payload back the way Postgres does for
    // `.insert(row).select().single()`. This matters: `done` now carries the
    // PERSISTED row rather than an optimistic copy, so a mock that returned a
    // bare {id} would let a test pass while the client got a message with no
    // content and no metadata.
    let inserted = null;
    b.insert = (payload) => {
      inserted = payload;
      return b;
    };
    b.update = () => b;
    b.select = () => b;
    b.eq = () => b;
    b.single = () =>
      Promise.resolve(
        inserted
          ? { data: { id: "row-1", created_at: "2026-01-01T00:00:00.000Z", ...inserted }, error: null }
          : singleResult,
      );
    // Thenable: lets `await builder.eq(...)` resolve.
    b.then = (resolve, reject) =>
      Promise.resolve({ data: null, error: null }).then(resolve, reject);
    return b;
  }
  // rpc is used by debitLLM (post-turn credit metering). The stream tests don't
  // care about billing, but runBlot awaits it — stub it so the turn completes.
  return { from: () => makeBuilder(), rpc: () => Promise.resolve({ data: null, error: null }) };
}

const baseArgs = () => ({
  userMessage: { id: "msg-1", role: "user", content: "hi" },
  userMessageContent: "hi",
  history: [],
  brandKit: null,
  businessProfile: null,
  supabase: makeFakeSupabase(),
  userId: "u-1",
  conversationId: "conv-1",
  conversation: { id: "conv-1", total_tokens: 0, metadata: {} },
  mode: "converse",
});

describe("runBlot SSE translation", () => {
  beforeEach(() => {
    mockGen.mockReset();
  });

  it("emits user_message → thinking → chunk → done in order on a simple text turn", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { content: "Hello ", done: false },
        { content: "world", done: false },
        {
          content: "Hello world",
          done: true,
          tokens: { prompt: 10, completion: 20, total: 30 },
        },
      ]),
    );

    const { controller, encoder, events, isClosed } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const types = events.map((e) => e.type);
    expect(types[0]).toBe("user_message");
    // The first status label fires after user_message
    expect(types[1]).toBe("thinking");
    // text content fires as chunk events
    expect(types.filter((t) => t === "chunk").length).toBeGreaterThanOrEqual(2);
    // last event is done
    expect(types[types.length - 1]).toBe("done");
    expect(isClosed()).toBe(true);

    const doneEvent = events[events.length - 1];
    expect(doneEvent.message.role).toBe("assistant");
    expect(doneEvent.message.content).toBe("Hello world");
    expect(doneEvent.tokens.total).toBe(30);
  });

  it("forwards plan_document yields as SSE plan_document events", async () => {
    const planDoc = { plan_id: "p-9", plan_data: { title: "Test plan" } };
    mockGen.mockReturnValue(
      makeStream([
        { planDocument: planDoc },
        {
          content: "",
          done: true,
          tokens: { prompt: 5, completion: 5, total: 10 },
          planDocument: planDoc,
        },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const planEvent = events.find((e) => e.type === "plan_document");
    expect(planEvent).toBeTruthy();
    expect(planEvent.data.plan_id).toBe("p-9");
    expect(planEvent.data.plan_data.title).toBe("Test plan");

    // done event should carry plan metadata on the optimistic assistant message
    const done = events.find((e) => e.type === "done");
    expect(done.message.metadata.plan_id).toBe("p-9");
    expect(done.message.metadata.plan_data.title).toBe("Test plan");
  });

  it("forwards promptForChoice yields as prompt_for_choice events", async () => {
    const choice = {
      type: "campaign_picker",
      campaigns: [{ id: "c1", name: "Spring" }],
      display_text: "Which campaign?",
    };
    mockGen.mockReturnValue(
      makeStream([
        { promptForChoice: choice },
        {
          content: "",
          done: true,
          tokens: { prompt: 5, completion: 5, total: 10 },
          promptForChoice: choice,
        },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const pfc = events.find((e) => e.type === "prompt_for_choice");
    expect(pfc).toBeTruthy();
    expect(pfc.data.type).toBe("campaign_picker");
    expect(pfc.data.campaigns).toHaveLength(1);

    const done = events.find((e) => e.type === "done");
    expect(done.message.metadata.prompt_for_choice.type).toBe("campaign_picker");
  });

  it("emits thinking → thinking_done transition when content follows thinking", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { thinking: "Looking at your data..." },
        { content: "Here's what I found.", done: false },
        {
          content: "Here's what I found.",
          done: true,
          tokens: { prompt: 5, completion: 5, total: 10 },
        },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const types = events.map((e) => e.type);
    const thinkingIdx = types.indexOf("thinking", 2); // skip the initial thinking event
    expect(thinkingIdx).toBeGreaterThan(-1);
    const transitionIdx = types.indexOf("thinking_done", thinkingIdx);
    expect(transitionIdx).toBeGreaterThan(thinkingIdx);
    // Chunk should arrive after the transition
    expect(types.indexOf("chunk", transitionIdx)).toBeGreaterThan(transitionIdx);
  });

  it("wraps pendingAction yields into pending_action on done.message.metadata", async () => {
    const pendingAction = {
      action: "pause",
      reason: "Cost climbed",
      payload: { entity_id: "c1", entity_type: "campaign" },
    };
    mockGen.mockReturnValue(
      makeStream([
        { pendingAction },
        {
          content: "I'll pause this for you.",
          done: true,
          tokens: { prompt: 5, completion: 5, total: 10 },
          pendingAction,
        },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const done = events.find((e) => e.type === "done");
    expect(done.message.metadata.pending_action).toBeTruthy();
    expect(done.message.metadata.pending_action.action).toBe("pause");
    // randomUUID gets attached
    expect(typeof done.message.metadata.pending_action.id).toBe("string");
  });

  it("surfaces tool_error yields on done.message.metadata.tool_error", async () => {
    mockGen.mockReturnValue(
      makeStream([
        {
          tool_error: { toolName: "analyze_ad_performance", error: "Meta API 500" },
        },
        {
          content: "",
          done: true,
          tokens: { prompt: 5, completion: 5, total: 10 },
        },
      ]),
    );

    const { controller, encoder, events, isClosed } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const done = events.find((e) => e.type === "done");
    expect(done).toBeTruthy();
    expect(done.message.metadata.tool_error.toolName).toBe("analyze_ad_performance");
    expect(done.message.metadata.tool_error.error).toBe("Meta API 500");
    // Controller closes cleanly even when only the tool errored.
    expect(isClosed()).toBe(true);
  });

  it("suppresses a tool_error when the turn still produced a substantive reply (self-recovery)", async () => {
    // consult_product_catalog errors on a wrong id, then Blot resolves by name and
    // writes a real answer. The failed lookup must NOT surface a "Couldn't complete"
    // card next to a working reply.
    const realReply =
      "Here's the honest picture before we commit. At $100/day the Ellie Pad math projects a cost per sale around $66 against an $88 break-even, so it's profitable but you won't exit learning cleanly.";
    mockGen.mockReturnValue(
      makeStream([
        { tool_error: { toolName: "consult_product_catalog", error: "No product with id ..." } },
        { content: realReply, done: true, tokens: { prompt: 5, completion: 5, total: 10 } },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const done = events.find((e) => e.type === "done");
    expect(done).toBeTruthy();
    expect(done.message.metadata.tool_error).toBeUndefined();
    expect(done.message.content).toContain("honest picture");
  });

  it("recovers from a generator that throws mid-stream — emits fallback chunk + done", async () => {
    // Generator yields one content delta, then throws. runBlot must catch,
    // emit a fallback chunk so the user isn't left with a hung indicator,
    // and still emit a done event before closing.
    mockGen.mockReturnValue(
      (async function* () {
        yield { content: "Starting...", done: false };
        throw new Error("upstream LLM blew up");
        yield { content: "Done", done: true, tokens: { prompt: 0, completion: 0, total: 0 } };
      })(),
    );

    const { controller, encoder, events, isClosed } = makeFakeController();

    // The route handler awaits runBlot; if runBlot lets the throw bubble,
    // the route's outer catch fires and the SSE connection ends ugly. The
    // contract is: runBlot itself never throws past its own try-catch.
    await expect(runBlot({ ...baseArgs(), controller, encoder })).resolves.toBeUndefined();

    const types = events.map((e) => e.type);
    // The partial "Starting..." chunk made it through over SSE before the throw.
    const chunks = events.filter((e) => e.type === "chunk");
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].content).toContain("Starting...");
    // Catch-branch injects a fallback chunk after the throw.
    expect(chunks[chunks.length - 1].content).toMatch(/trouble|having trouble/i);
    // done still fires and controller closes cleanly.
    expect(types[types.length - 1]).toBe("done");
    expect(isClosed()).toBe(true);
    // Persisted message reflects the fallback (fullContent is set from the
    // final `done` yield only, matching streamHandler's contract — when the
    // generator throws mid-stream there is no done yield, so the catch-branch
    // fallback becomes the persisted content).
    const done = events[events.length - 1];
    expect(done.message.content).toMatch(/trouble|having trouble/i);
  });

  it("on client abort mid-stream: persists the partial as `stopped`, no error fallback", async () => {
    // Generator yields one delta then throws while the abort signal is set —
    // the client-disconnect path. runBlot must keep the partial (not overwrite
    // it with the "having trouble" fallback) and flag the message `stopped`.
    mockGen.mockReturnValue(
      (async function* () {
        yield { content: "Here's the start of my thought", done: false };
        throw Object.assign(new Error("stream aborted"), { name: "AbortError" });
      })(),
    );

    const { controller, encoder, events, isClosed } = makeFakeController();
    const abortSignal = { aborted: true };
    await expect(
      runBlot({ ...baseArgs(), controller, encoder, abortSignal }),
    ).resolves.toBeUndefined();

    const done = events.find((e) => e.type === "done");
    expect(done).toBeTruthy();
    // Persisted content is the streamed partial — not the error fallback.
    expect(done.message.content).toBe("Here's the start of my thought");
    expect(done.message.content).not.toMatch(/trouble/i);
    // Flagged so the UI shows "Response stopped early / Continue".
    expect(done.message.metadata.stopped).toBe(true);
    // No "having trouble" chunk was pushed to the client.
    const chunks = events.filter((e) => e.type === "chunk");
    expect(chunks.some((c) => /trouble/i.test(c.content))).toBe(false);
    expect(isClosed()).toBe(true);
  });

  it("a clean completion that coincides with a set abort signal is NOT flagged stopped", async () => {
    // The stream finished naturally (a `done` chunk arrived); the abort merely
    // fired as the client left afterward. Content is whole → don't mislabel it.
    mockGen.mockReturnValue(
      makeStream([
        { content: "All done.", done: false },
        { content: "All done.", done: true, tokens: { prompt: 3, completion: 3, total: 6 } },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    const abortSignal = { aborted: true };
    await runBlot({ ...baseArgs(), controller, encoder, abortSignal });

    const done = events.find((e) => e.type === "done");
    expect(done.message.content).toBe("All done.");
    expect(done.message.metadata.stopped).toBeUndefined();
  });

  it("non-abort mid-stream throw still shows the error fallback (unchanged)", async () => {
    // Same throw, but abort signal NOT set — a real upstream failure. Behavior
    // must be identical to before: fallback text, no `stopped` flag.
    mockGen.mockReturnValue(
      (async function* () {
        yield { content: "Starting...", done: false };
        throw new Error("upstream LLM blew up");
      })(),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder, abortSignal: { aborted: false } });

    const done = events.find((e) => e.type === "done");
    expect(done.message.content).toMatch(/trouble/i);
    expect(done.message.metadata.stopped).toBeUndefined();
  });

  it("flags assistant message with blot_unified marker for downstream auditing", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { content: "ack", done: false },
        {
          content: "ack",
          done: true,
          tokens: { prompt: 1, completion: 1, total: 2 },
        },
      ]),
    );

    const { controller, encoder, events } = makeFakeController();
    await runBlot({ ...baseArgs(), controller, encoder });

    const done = events.find((e) => e.type === "done");
    expect(done.message.metadata.blot_unified).toBe(true);
  });

  /**
   * `done` is a durability claim, not a "finished talking" signal.
   *
   * runBlot used to close the stream first and fire the assistant-message insert
   * unawaited, for latency. Vercel freezes the function the moment the response
   * completes, so that write landed only if it happened to flush in time.
   * Dogfooded 2026-08-14 on the live account: a 4-turn campaign chat billed 4
   * turns and persisted 2. Because every turn rebuilds history by READING
   * chat_messages (the browser never sends prior turns back), the dropped rows
   * were amnesia, not a missing log line — Blot proposed three angles, the row
   * never committed, and the next turn could not see them. "Run those" pointed
   * at nothing.
   *
   * These lock the ordering, which is the whole fix. Ordering is not observable
   * from the final event list, so they assert against a recorded interleaving.
   */
  describe("durability of the turn", () => {
    /** Supabase mock that timestamps chat_messages inserts into a shared log. */
    function makeOrderTrackingSupabase(log) {
      function makeBuilder(table) {
        const b = {};
        let inserted = null;
        b.insert = (payload) => {
          inserted = payload;
          if (table === "chat_messages") log.push(`insert:${payload.role}`);
          return b;
        };
        b.update = () => b;
        b.select = () => b;
        b.eq = () => b;
        b.single = () =>
          Promise.resolve(
            inserted
              ? { data: { id: "row-1", ...inserted }, error: null }
              : { data: { id: "row-1" }, error: null },
          );
        b.then = (resolve, reject) =>
          Promise.resolve({ data: null, error: null }).then(resolve, reject);
        return b;
      }
      return {
        from: (table) => makeBuilder(table),
        rpc: () => Promise.resolve({ data: null, error: null }),
      };
    }

    it("commits the assistant row BEFORE emitting done", async () => {
      mockGen.mockReturnValue(
        makeStream([
          { content: "three angles", done: false },
          { content: "three angles", done: true, tokens: { prompt: 1, completion: 1, total: 2 } },
        ]),
      );

      const log = [];
      const { controller, encoder } = makeFakeController();
      // Wrap enqueue so the `done` frame lands in the same ordering log.
      const origEnqueue = controller.enqueue.bind(controller);
      controller.enqueue = (data) => {
        const text = data instanceof Uint8Array ? new TextDecoder().decode(data) : data;
        if (text.includes('"type":"done"')) log.push("done");
        return origEnqueue(data);
      };

      await runBlot({
        ...baseArgs(),
        controller,
        encoder,
        supabase: makeOrderTrackingSupabase(log),
      });

      expect(log).toContain("insert:assistant");
      expect(log).toContain("done");
      // The whole bug in one assertion: the row must exist before the client is
      // told the turn is finished.
      expect(log.indexOf("insert:assistant")).toBeLessThan(log.indexOf("done"));
    });

    it("carries the real persisted row in done, never a placeholder id", async () => {
      mockGen.mockReturnValue(
        makeStream([
          { content: "ack", done: false },
          { content: "ack", done: true, tokens: { prompt: 1, completion: 1, total: 2 } },
        ]),
      );

      const { controller, encoder, events } = makeFakeController();
      await runBlot({ ...baseArgs(), controller, encoder });

      const done = events.find((e) => e.type === "done");
      // The client hangs approval cards off this id and refetches by it, so a
      // temp- placeholder meant a card that sat disabled until a manual refresh.
      expect(done.message.id).toBe("row-1");
      expect(String(done.message.id).startsWith("temp-")).toBe(false);
      expect(done.not_saved).toBeUndefined();
    });

    it("marks the turn not_saved when the row fails to commit", async () => {
      mockGen.mockReturnValue(
        makeStream([
          { content: "ack", done: false },
          { content: "ack", done: true, tokens: { prompt: 1, completion: 1, total: 2 } },
        ]),
      );

      // Insert rejects. The reply is on screen but absent from history, so the
      // turn must not read as a normal one — same doctrine as streamFailure.js.
      const failingSupabase = {
        from: () => {
          const b = {};
          b.insert = () => b;
          b.update = () => b;
          b.select = () => b;
          b.eq = () => b;
          b.single = () => Promise.resolve({ data: null, error: { message: "insert failed" } });
          b.then = (resolve, reject) =>
            Promise.resolve({ data: null, error: null }).then(resolve, reject);
          return b;
        },
        rpc: () => Promise.resolve({ data: null, error: null }),
      };

      const { controller, encoder, events } = makeFakeController();
      await runBlot({ ...baseArgs(), controller, encoder, supabase: failingSupabase });

      const done = events.find((e) => e.type === "done");
      expect(done.not_saved).toBe(true);
      // No id at all, so nothing downstream treats it as a fetchable row.
      expect(done.message.id).toBeNull();
      expect(done.message.content).toBe("ack");
    });
  });
});
