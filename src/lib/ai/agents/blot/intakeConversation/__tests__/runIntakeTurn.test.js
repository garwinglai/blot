/**
 * runIntakeTurn — runtime tests.
 *
 * Mocks chatStreamUnified to control what the "LLM" produces; uses an
 * in-memory fake supabase to capture writes. Verifies the streaming
 * protocol, metadata shape, and the programmatic fallback when the LLM
 * yields no prose.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// chatStreamUnified mock — per-test we set the yield sequence via mockGen.
const mockGen = vi.fn();
vi.mock("@/lib/ai/shared/chatRuntime/chatStreamUnified", () => ({
  chatStreamUnified: (...args) => mockGen(...args),
}));

import { runIntakeTurn } from "../runIntakeTurn";

function makeStream(seq) {
  return (async function* () {
    for (const ev of seq) yield ev;
  })();
}

function makeFakeController() {
  const events = [];
  let closed = false;
  const encoder = new TextEncoder();
  const controller = {
    enqueue(data) {
      if (closed) throw new Error("controller closed");
      const text = data instanceof Uint8Array ? new TextDecoder().decode(data) : data;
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
 * Minimal supabase fake. Captures every insert/update for assertions, and
 * handles the runIntakeTurn chains:
 *   from("conversations").select("metadata").eq(id).eq(user).maybeSingle()
 *   from("conversations").update({metadata}).eq(id).eq(user)
 *   from("chat_messages").insert({...}).select().single()
 */
function makeFakeSupabase(existingMetadata = {}) {
  const calls = { inserts: [], updates: [] };
  let insertCounter = 0;
  function from(table) {
    return {
      select() {
        return {
          eq() {
            return {
              eq() {
                return {
                  maybeSingle() {
                    return Promise.resolve({ data: { metadata: existingMetadata }, error: null });
                  },
                };
              },
            };
          },
        };
      },
      update(payload) {
        return {
          eq() {
            return {
              eq() {
                calls.updates.push({ table, payload });
                return Promise.resolve({ data: null, error: null });
              },
            };
          },
        };
      },
      insert(payload) {
        const row = { ...payload, id: `msg-${++insertCounter}`, created_at: new Date().toISOString() };
        calls.inserts.push({ table, row });
        return {
          select() {
            return {
              single() {
                return Promise.resolve({ data: row, error: null });
              },
            };
          },
        };
      },
    };
  }
  // rpc is used by debitLLM (post-turn credit metering) — irrelevant to intake,
  // but runBlot awaits it, so stub it to let the turn complete.
  return { from, calls, rpc: () => Promise.resolve({ data: null, error: null }) };
}

describe("runIntakeTurn — next_step mode", () => {
  beforeEach(() => {
    mockGen.mockReset();
  });

  it("streams LLM prose, persists assistant message with intake_card_request metadata", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { content: "Snowboard pulled up. ", done: false },
        { content: "Numbers say $40/day for a week.", done: false },
        { done: true, content: "Snowboard pulled up. Numbers say $40/day for a week.", tokens: { prompt: 100, completion: 20, total: 120 } },
      ])
    );

    const sb = makeFakeSupabase();
    const { controller, encoder, events } = makeFakeController();

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: "snowboard-id" } },
      contextSnapshot: { business: { products: [] } },
      mode: "next_step",
    });

    expect(result.prose).toContain("Snowboard pulled up");
    // After product, the only remaining required field is budget — which is
    // CONVERSATIONAL (no card). runIntakeTurn streams the prose and surfaces
    // no intake card; the user's budget reply is handled by runBlot's set_budget.
    expect(result.intakeCardRequest).toBeNull();

    // Assistant message persisted as prose-only (no intake_card_request).
    const insert = sb.calls.inserts.find((i) => i.table === "chat_messages");
    expect(insert).toBeDefined();
    expect(insert.row.role).toBe("assistant");
    expect(insert.row.metadata.intake_card_request).toBeUndefined();

    // working_draft persisted with mode=plan.
    const update = sb.calls.updates.find((u) => u.table === "conversations");
    expect(update.payload.metadata.mode).toBe("plan");
    expect(update.payload.metadata.working_draft).toBeDefined();

    // SSE protocol: thinking → chunk(s) → done.
    expect(events[0].type).toBe("thinking");
    expect(events.some((e) => e.type === "chunk" && e.content.includes("Snowboard"))).toBe(true);
    const doneEvent = events.find((e) => e.type === "done");
    expect(doneEvent).toBeDefined();
    expect(doneEvent.message.id).toBe("msg-1");
  });

  it("enriches intake_card_request with product prefill so cards render populated", async () => {
    // Regression: the StrategistProductPricingCard (and budget/geo/audience
    // cards) read request.prefill to populate fields. Without enrichment
    // they render blank and the user retypes everything.
    mockGen.mockReturnValue(
      makeStream([
        { done: true, content: "Lock in price + margin below.", tokens: { prompt: 80, completion: 10, total: 90 } },
      ])
    );
    const sb = makeFakeSupabase();
    const { controller, encoder } = makeFakeController();

    const productRow = {
      id: "snowboard-id",
      name: "Premium Snowboard",
      image_url: null,
      price_cents: 80000,
      // AOV intentionally null so productEconomicsIncomplete fires and
      // routes the runtime to product_pricing instead of customer_list.
      aov_cents: null,
      margin_pct: 25,
      product_type: "physical_product",
      landing_page_url: "https://example.com/snowboard",
    };

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: "snowboard-id" } },
      contextSnapshot: { business: { products: [productRow] } },
      mode: "next_step",
    });

    expect(result.intakeCardRequest.card_type).toBe("product_pricing");
    // The card needs every economics field on prefill.product so the form
    // opens populated. Missing AOV stays null (the card renders blank for
    // unknown values); the others must be present.
    const prefillProduct = result.intakeCardRequest.prefill?.product;
    expect(prefillProduct).toBeTruthy();
    expect(prefillProduct.id).toBe("snowboard-id");
    expect(prefillProduct.name).toBe("Premium Snowboard");
    expect(prefillProduct.price_cents).toBe(80000);
    expect(prefillProduct.margin_pct).toBe(25);
    expect(prefillProduct.product_type).toBe("physical_product");
    // landing_page_url on the products row is exposed to the card as
    // product_url (the field the form reads).
    expect(prefillProduct.product_url).toBe("https://example.com/snowboard");
    expect(prefillProduct.aov_cents).toBeNull();
  });

  it("falls back to programmatic prose when LLM yields no content", async () => {
    mockGen.mockReturnValue(makeStream([{ done: true, content: "", tokens: { prompt: 50, completion: 0, total: 50 } }]));

    const sb = makeFakeSupabase();
    const { controller, encoder, events } = makeFakeController();

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      contextSnapshot: { business: {} },
      mode: "next_step",
      justSubmittedField: "product_id_choice",
    });

    // Fallback prose is non-empty and acknowledges the submission.
    expect(result.prose.length).toBeGreaterThan(0);
    expect(result.prose.toLowerCase()).toMatch(/locked|next|below/);
    // SSE chunk for the fallback content is emitted.
    expect(events.some((e) => e.type === "chunk")).toBe(true);
  });

  it("falls back to programmatic prose when LLM stream throws", async () => {
    mockGen.mockImplementation(() => {
      return (async function* () {
        throw new Error("LLM unavailable");
      })();
    });

    const sb = makeFakeSupabase();
    const { controller, encoder } = makeFakeController();

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: "p1" } },
      contextSnapshot: { business: {} },
      mode: "next_step",
    });

    // User still gets prose + a persisted message even when the LLM errors.
    expect(result.prose.length).toBeGreaterThan(0);
    // After product, budget is next — conversational, no card surfaced.
    expect(result.intakeCardRequest).toBeNull();
  });

  it("normalizes a card_type passed as justSubmittedField into its schema field", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { done: true, content: "Locked.", tokens: { prompt: 50, completion: 5, total: 55 } },
      ])
    );

    const sb = makeFakeSupabase();
    const { controller, encoder } = makeFakeController();

    await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: {
        user_inputs: {
          product_id_choice: "p1",
          budget_intent: { confirmed_at: "2026-05-19T00:00:00Z", daily_cents: 5000 },
        },
      },
      contextSnapshot: { business: {} },
      // Caller passed the card_type instead of the schema field — runtime
      // should normalize via fieldForCard before building the prompt.
      justSubmittedField: "budget_schedule",
      mode: "next_step",
    });

    // Inspect what the prompt builder received via the chatStreamUnified mock.
    const callArgs = mockGen.mock.calls[0][0];
    expect(callArgs.systemPrompt).toContain("[JUST SUBMITTED]");
    expect(callArgs.systemPrompt).toContain("Budget:");
  });
});

describe("runIntakeTurn — plan_start mode", () => {
  beforeEach(() => {
    mockGen.mockReset();
  });

  it("opens with no setup card and leads into the next gap (cardless budget here)", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { content: "Let's build a campaign for your snowboard.", done: false },
        { done: true, content: "Let's build a campaign for your snowboard.", tokens: { prompt: 80, completion: 10, total: 90 } },
      ])
    );

    const sb = makeFakeSupabase();
    const { controller, encoder } = makeFakeController();

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: { product_id_choice: "snowboard-id" } },
      contextSnapshot: { business: { brand_name: "Acme", products: [] } },
      mode: "plan_start",
    });

    const insert = sb.calls.inserts.find((i) => i.table === "chat_messages");
    // No SetupCard any more.
    expect(insert.row.metadata.setup_card).toBeUndefined();
    expect(insert.row.metadata.plan_continue).toBeUndefined();
    // Product is picked and the economics gate can't fire (product not in the
    // snapshot), so the next gap is the conversational budget — prose, no card.
    expect(insert.row.metadata.intake_card_request).toBeUndefined();
    expect(result.intakeCardRequest).toBeNull();
    expect(result.prose).toContain("snowboard");
  });

  it("surfaces the product picker on plan_start when no product is chosen", async () => {
    mockGen.mockReturnValue(
      makeStream([
        { content: "Let's pick the product first.", done: false },
        { done: true, content: "Let's pick the product first.", tokens: { prompt: 80, completion: 10, total: 90 } },
      ])
    );

    const sb = makeFakeSupabase();
    const { controller, encoder } = makeFakeController();

    const result = await runIntakeTurn({
      controller,
      encoder,
      supabase: sb,
      userId: "user-1",
      conversationId: "conv-1",
      conversation: { metadata: {} },
      workingDraft: { user_inputs: {} },
      contextSnapshot: { business: { products: [] } },
      mode: "plan_start",
    });

    expect(result.intakeCardRequest?.card_type).toBe("product_pick");
  });
});
