/**
 * Fetching one conversation, and deciding what a failure means.
 *
 * Extracted from useChat so both halves are testable without rendering the hook
 * (same reason pipelineVisibility.js lives beside it).
 */

/**
 * GET a conversation, surfacing HTTP failures as thrown errors.
 *
 * A bare `res.json()` hands the 404 body — `{ error: "Conversation not found" }`
 * — back to SWR as a SUCCESSFUL result. It carries no `messages`, so useChat's
 * sync effect bails on every render and the panel sits on an empty chat forever:
 * no error, no retry, no way out but a reload. That is the dead end you hit
 * opening a stale or deleted /c/<id> link.
 *
 * The status rides on the error so the caller can tell a conversation that is
 * gone from a server that hiccuped.
 *
 * @param {string} url
 * @returns {Promise<Object>}
 */
export async function fetchConversation(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error(`GET ${url} failed with ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/**
 * Does this failure mean the conversation id itself is bad?
 *
 * Deliberately narrow. 404 (deleted or never existed) and 403 (someone else's)
 * are the only two where the id can never resolve, and only those are worth
 * discarding the user's place for. A 500, a timeout, or an offline blip must
 * fall through to SWR's own retry — dropping someone into a new chat because
 * the server blinked would lose the conversation they were reading.
 *
 * @param {{ status?: number } | null | undefined} error
 * @returns {boolean}
 */
export function isMissingConversation(error) {
  return error?.status === 404 || error?.status === 403;
}
