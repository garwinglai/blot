/**
 * Synthetic trigger — "who builds this campaign?"
 *
 * The owner asked for a campaign in chat and nothing has been started yet. The
 * "+ Campaign" button asks this question in a modal before anything is built;
 * asking in chat means the same fork is offered wherever the request is made,
 * instead of the chat silently taking the Blot-builds path.
 *
 * Deterministic short-circuit, no LLM call: the prose and the two buttons are
 * fixed, and the route runs this INSTEAD of runBlot. A prompt guard telling the
 * model to ask first is the version that does not survive contact with campaign
 * context — see newCampaignChoice.js for where that was proved.
 *
 * ASKED ONCE PER CHAT. `build_method` goes onto the conversation the moment the
 * question is put up, so the rest of the intake (which classifies as plan intent
 * turn after turn) is never interrupted by the same card again.
 */

import { resolveTurnProductAnchor } from "../activeProductAnchor";

function buildSSEEmitter(controller, encoder) {
  return (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {
      // ignored — stream may already be closed
    }
  };
}

const PROSE =
  "Two ways to do this. I can build the whole campaign for you, or you build it "
  + "yourself and ask me for anything as you go. Both land on the same campaign "
  + "page, ready to launch.";

/**
 * @param {Object} args
 * @param {ReadableStreamDefaultController} args.controller
 * @param {TextEncoder} args.encoder
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {string} args.content — the user's message
 * @param {Object} [args.mentions] — resolved @-mentions ({ products, ... })
 * @param {Object} [args.conversationMetadata] — merged into, never replaced
 */
export async function runBuildMethodChoiceTrigger({
  controller,
  encoder,
  supabase,
  userId,
  conversationId,
  content,
  mentions = {},
  conversationMetadata = {},
}) {
  const emit = buildSSEEmitter(controller, encoder);

  // Persist the user message so it stays in chat history — the product they
  // named rides along, so the build path picks up from it rather than re-asking.
  const { data: userMessageRow } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "user",
      content,
      metadata: { mentions },
    })
    .select()
    .single();

  if (userMessageRow) {
    emit({ type: "user_message", message: userMessageRow });
  }

  emit({ type: "chunk", content: PROSE });

  const assistantMetadata = { mode: "plan", build_method_choice: {} };

  const { data: assistantMessageRow } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: PROSE,
      metadata: assistantMetadata,
    })
    .select()
    .single();

  /**
   * ⚠️ ANCHOR THE PRODUCT, DO NOT JUST STORE THE MENTION. This function runs INSTEAD of runBlot, so
   * it is solely responsible for everything runBlot would have persisted about this turn — and the
   * active-product anchor is the one that matters, because it is the only thing that carries the
   * product past a turn that says "go ahead".
   *
   * It used to write only `build_method` and rely on the mention sitting on the message row, which
   * nothing reads for the anchor. Live on nomohaus.com 2026-08-29, "Create a campaign for @Ellie
   * Pad" landed here, and every turn after it resolved no product: the plan was built with
   * `product_focus: null`, so it carried no price, no margin and no landing URL, and the pre-launch
   * page read had nothing to open. The comment above this block already promised this behavior
   * ("the product they named rides along") — the code just never did it.
   *
   * Merged, never replaced, and only when the turn names exactly one product (see
   * resolveTurnProductAnchor): a fork turn that mentions two is a comparison, not a choice.
   */
  const anchorProductId = resolveTurnProductAnchor(mentions);

  // Mark the question as asked (the guard against re-asking) and keep
  // updated_at fresh so the chat sorts to the top of History.
  await supabase
    .from("conversations")
    .update({
      metadata: {
        ...(conversationMetadata || {}),
        build_method: { asked_at: new Date().toISOString(), choice: null },
        ...(anchorProductId && { active_product_id: anchorProductId }),
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  emit({
    type: "done",
    message:
      assistantMessageRow || {
        id: `temp-${conversationId}`,
        conversation_id: conversationId,
        role: "assistant",
        content: PROSE,
        metadata: assistantMetadata,
      },
  });

  try {
    controller.close();
  } catch (_) {
    // already closed
  }
}
