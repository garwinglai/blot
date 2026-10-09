import { describe, it, expect } from "vitest";
import { streamFirst, turnProgress } from "../streamFirst";

const SSE = { "Content-Type": "text/event-stream" };
const events = async (res) =>
  [...(await res.text()).matchAll(/^data: (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
const sseResponse = (...data) =>
  new Response(data.map((d) => `data: ${JSON.stringify(d)}\n\n`).join(""), { headers: SSE });

describe("streamFirst", () => {
  it("answers before the turn is prepared, with the steps named so far", async () => {
    const progress = turnProgress();
    progress.step("Looking over your business...");
    let finish;
    const prepared = new Promise((r) => { finish = r; });
    const res = streamFirst(prepared, progress, SSE);
    // The Response exists while the preparation is still running.
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    progress.step("Pulling up your brand kit...");
    finish(sseResponse({ type: "user_message" }, { type: "done" }));
    expect((await events(res)).map((e) => e.step || e.type)).toEqual([
      "Looking over your business...", "Pulling up your brand kit...", "user_message", "done",
    ]);
  });

  it("turns a JSON error from the preparation into an error event", async () => {
    const res = streamFirst(
      Promise.resolve(new Response(JSON.stringify({ error: "Failed to save message" }), { status: 500 })),
      turnProgress(), SSE,
    );
    expect((await events(res)).at(-1)).toEqual({ type: "error", error: "Failed to save message" });
  });

  it("turns a thrown preparation into an error event", async () => {
    const res = streamFirst(Promise.reject(new Error("boom")), turnProgress(), SSE);
    expect((await events(res)).at(-1)).toEqual({ type: "error", error: "boom" });
  });
});
