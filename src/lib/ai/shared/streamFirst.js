/**
 * Open a chat turn's SSE stream at once, and run the turn's preparation inside
 * it.
 *
 * ⚠️ WHY: the chat route read the brand kit, the business, Meta, the landing
 * page and more, and ran the mode classifier, all BEFORE it returned a
 * Response. The browser heard nothing for that whole time (16s measured on dev
 * 2026-10-09) and showed a placeholder that looked frozen. Now the headers and
 * a first thinking label go out on the first tick, and `progress.step()` names
 * each part of the preparation as it runs.
 *
 * `prepared` is the promise of the Response the route used to return. Its SSE
 * body is piped through untouched. A non-stream answer (a JSON error from deep
 * in the preparation) becomes an SSE `error` event, the same shape the turn's
 * own failures use, since the status line has already been sent.
 */

const encoder = new TextEncoder();
const frame = (data) => encoder.encode(`data: ${JSON.stringify(data)}\n\n`);

/** Steps named before the stream exists are held, then sent in order. */
export function turnProgress() {
  let controller = null;
  const held = [];
  const send = (data) => {
    if (!controller) return void held.push(data);
    try { controller.enqueue(frame(data)); } catch { /* the client left */ }
  };
  return {
    step: (label) => send({ type: "thinking", step: label }),
    attach(c) {
      controller = c;
      for (const data of held.splice(0)) send(data);
    },
  };
}

export function streamFirst(prepared, progress, headers) {
  let inner = null;
  const stream = new ReadableStream({
    async start(controller) {
      progress.attach(controller);
      try {
        const res = await prepared;
        if (!(res.headers.get("content-type") || "").includes("text/event-stream") || !res.body) {
          const body = await res.json().catch(() => ({}));
          controller.enqueue(frame({ type: "error", error: body.error || body.message || "Failed to process message" }));
          return controller.close();
        }
        inner = res.body.getReader();
        for (;;) {
          const { done, value } = await inner.read();
          if (done) break;
          controller.enqueue(value);
        }
        controller.close();
      } catch (err) {
        try {
          controller.enqueue(frame({ type: "error", error: err?.message || "Failed to process message" }));
          controller.close();
        } catch { /* already closed */ }
      }
    },
    // The browser left. The turn itself stops on request.signal; this only stops reading it.
    cancel(reason) {
      inner?.cancel(reason).catch(() => {});
    },
  });
  return new Response(stream, { headers });
}
