/**
 * Synthetic trigger — "new campaign while a plan already exists".
 *
 * Deterministic short-circuit. When the conversation already has a plan
 * (generated plan via active_plan_id, or an in-progress intake draft) AND the
 * classifier flags new_campaign_intent, the route runs this trigger INSTEAD of
 * runBlot. It surfaces a two-button card — "Edit current plan" / "Start new
 * campaign" — so the choice never depends on the LLM honoring a prompt guard
 * (which it demonstrably does not when intake context competes).
 *
 * No LLM call: the prose + card are fixed. Each campaign should live in its own
 * chat, so "Start new campaign" opens a fresh one; "Edit current plan" sends a
 * normal edit message that flows through runBlot as usual.
 */

function buildSSEEmitter(controller, encoder) {
  return (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {
      // ignored — stream may already be closed
    }
  };
}

/**
 * @param {Object} args
 * @param {ReadableStreamDefaultController} args.controller
 * @param {TextEncoder} args.encoder
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {string} args.content — the user's message
 * @param {Object} [args.mentions] — resolved @-mentions ({ products, ... })
 */
export async function runNewCampaignChoiceTrigger({
  controller,
  encoder,
  supabase,
  userId,
  conversationId,
  content,
  mentions = {},
}) {
  const emit = buildSSEEmitter(controller, encoder);

  // Name the product the user pointed at, if any — lets the card open with a
  // specific line ("Start a new campaign for X") instead of the generic copy.
  const firstProduct = Array.isArray(mentions?.products) ? mentions.products[0] : null;
  const detectedProduct =
    (firstProduct && (firstProduct.title || firstProduct.name)) || null;

  // Persist the user message so it stays in chat history.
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

  const prose = detectedProduct
    ? `There's already a campaign plan in this chat. Want to edit it, or start a new campaign for ${detectedProduct}? Each campaign works best in its own chat — it keeps the strategy and context clean.`
    : "There's already a campaign plan in this chat. Want to edit the current plan, or start a new campaign? Each campaign works best in its own chat — it keeps the strategy and context clean.";

  emit({ type: "chunk", content: prose });

  const assistantMetadata = {
    mode: "plan",
    new_campaign_choice: { detected_product: detectedProduct },
  };

  const { data: assistantMessageRow } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: prose,
      metadata: assistantMetadata,
    })
    .select()
    .single();

  // Keep the conversation's updated_at fresh so it sorts to the top of History.
  await supabase
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("user_id", userId);

  emit({
    type: "done",
    message:
      assistantMessageRow || {
        id: `temp-${conversationId}`,
        conversation_id: conversationId,
        role: "assistant",
        content: prose,
        metadata: assistantMetadata,
      },
  });

  try {
    controller.close();
  } catch (_) {
    // already closed
  }
}
