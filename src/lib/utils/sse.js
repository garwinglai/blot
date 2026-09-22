/**
 * SSE (Server-Sent Events) stream parsing utility
 * Handles parsing of SSE responses from streaming endpoints
 */

/**
 * Parse an SSE stream and call handlers for different event types
 * @param {ReadableStreamDefaultReader} reader - Response body reader
 * @param {Object} handlers - Event handlers
 * @param {Function} handlers.onUserMessage - Called with user message data
 * @param {Function} handlers.onChunk - Called with content chunk
 * @param {Function} handlers.onPromptForChoice - Called with prompt_for_choice data (during stream)
 * @param {Function} handlers.onDone - Called with final message
 * @param {Function} handlers.onOutOfCredits - Called when a mid-turn generation
 *   is refused for lack of credits ({ plan, heldBack, purchasedDollars })
 * @param {Function} handlers.onPlanFilling - Blot started writing into the open draft
 * @param {Function} handlers.onPlanFilled - …and finished (data.failed when it didn't)
 * @param {Function} handlers.onError - Called with error message
 * @returns {Promise<{userMessage: Object|null, assistantMessage: Object|null}>}
 */
export async function parseSSEStream(reader, handlers) {
  const decoder = new TextDecoder();
  let userMessage = null;
  let assistantMessage = null;
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    // Keep the last (potentially incomplete) line in the buffer
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;

      try {
        const data = JSON.parse(line.slice(6));

        if (data.type === "user_message") {
          userMessage = data.message;
          handlers.onUserMessage?.(data.message);
        } else if (data.type === "thinking") {
          handlers.onThinking?.(data.step);
        } else if (data.type === "thinking_headline") {
          // What the whole turn is doing, sent once. The per-step labels keep moving
          // underneath it; this one does not. See runBlot.
          handlers.onThinkingHeadline?.(data.step);
        } else if (data.type === "pipeline_plan") {
          handlers.onPipelinePlan?.(data.steps);
        } else if (data.type === "pipeline_step") {
          handlers.onPipelineStep?.(data);
        } else if (data.type === "thinking_done") {
          handlers.onThinkingDone?.();
        } else if (data.type === "ack") {
          handlers.onAck?.(data.content);
        } else if (data.type === "chunk") {
          handlers.onChunk?.(data.content);
        } else if (data.type === "plan_pending") {
          handlers.onPlanPending?.(data);
        } else if (data.type === "plan_document") {
          handlers.onPlanDocument?.(data.data);
        } else if (data.type === "prompt_for_choice") {
          handlers.onPromptForChoice?.(data.data);
        } else if (data.type === "image_result") {
          handlers.onImageResult?.(data.data);
        } else if (data.type === "out_of_credits") {
          // Credits ran out MID-turn (a generation the pre-turn gate couldn't
          // price). Side-channel, not an error: the turn keeps streaming and the
          // model still explains itself in chat — this just opens the modal too.
          handlers.onOutOfCredits?.(data);
        } else if (data.type === "plan_filling") {
          // Blot is writing settings into the open draft (fill_campaign_draft).
          handlers.onPlanFilling?.(data);
        } else if (data.type === "plan_filled") {
          // …and it landed (or failed). Carries the merged plan_data so the
          // panel can render the new values without a refetch.
          handlers.onPlanFilled?.(data);
        } else if (data.type === "campaign_health_dirty") {
          // A chat tool just wrote campaign health/ledger data — the open report should refetch.
          handlers.onCampaignHealthDirty?.(data);
        } else if (data.type === "done") {
          assistantMessage = data.message;
          handlers.onDone?.(data.message);
        } else if (data.type === "error") {
          handlers.onError?.(data.error);
          throw new Error(data.error);
        }
      } catch (parseError) {
        if (parseError.message && !parseError.name?.includes("Syntax")) {
          throw parseError;
        }
        // JSON parse error — line was incomplete despite buffering; log and skip
        if (line.slice(6).trim()) {
          console.warn("Failed to parse SSE data:", line.slice(6).substring(0, 100));
        }
      }
    }
  }

  // Flush any remaining buffer content
  if (buffer.startsWith("data: ")) {
    try {
      const data = JSON.parse(buffer.slice(6));
      if (data.type === "done") {
        assistantMessage = data.message;
        handlers.onDone?.(data.message);
      }
    } catch (_) {}
  }

  return { userMessage, assistantMessage };
}
