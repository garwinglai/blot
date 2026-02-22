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
 * @param {Function} handlers.onError - Called with error message
 * @returns {Promise<{userMessage: Object|null, assistantMessage: Object|null}>}
 */
export async function parseSSEStream(reader, handlers) {
  const decoder = new TextDecoder();
  let userMessage = null;
  let assistantMessage = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const text = decoder.decode(value);
    const lines = text.split("\n");

    for (const line of lines) {
      if (line.startsWith("data: ")) {
        try {
          const data = JSON.parse(line.slice(6));

          if (data.type === "user_message") {
            userMessage = data.message;
            handlers.onUserMessage?.(data.message);
          } else if (data.type === "thinking_delta") {
            handlers.onThinkingDelta?.(data.content);
          } else if (data.type === "thinking") {
            handlers.onThinking?.(data.step);
          } else if (data.type === "pipeline_plan") {
            handlers.onPipelinePlan?.(data.steps);
          } else if (data.type === "pipeline_step") {
            handlers.onPipelineStep?.(data);
          } else if (data.type === "chunk") {
            handlers.onChunk?.(data.content);
          } else if (data.type === "prompt_for_choice") {
            handlers.onPromptForChoice?.(data.data);
          } else if (data.type === "done") {
            assistantMessage = data.message;
            handlers.onDone?.(data.message);
          } else if (data.type === "error") {
            handlers.onError?.(data.error);
            throw new Error(data.error);
          }
        } catch (parseError) {
          // Ignore parse errors for incomplete JSON
          if (line.slice(6).trim() && !parseError.message.includes("error")) {
            console.warn("Failed to parse SSE data:", line.slice(6));
          }
        }
      }
    }
  }

  return { userMessage, assistantMessage };
}
