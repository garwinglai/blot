/**
 * Feature flag for aborting the server-side LLM stream when the client
 * disconnects (navigate away, refresh, switch chats, or hit Stop).
 *
 * ON by default with a one-line KILL SWITCH: set STREAM_ABORT_ON_DISCONNECT=false
 * to fall back to the legacy "run to completion regardless of the client" behavior.
 *
 * Why default-on: without it, an abandoned turn keeps the model running to
 * completion (up to maxDuration=300s), burning full Opus tokens for a reply
 * nobody reads. Wiring the request's abort signal into streamText stops the
 * model the moment the connection drops. runBlot still persists whatever
 * streamed before the cut (tagged `stopped`) so a navigate-away/refresh never
 * loses the reply — it just stops paying for the rest.
 *
 * Kept as a kill switch (not deleted) so a regression — e.g. a proxy that drops
 * long connections and truncates good replies — can be reverted instantly
 * without a code change.
 */
export function isStreamAbortOnDisconnectEnabled() {
  return process.env.STREAM_ABORT_ON_DISCONNECT !== "false";
}
