import { describe, it, expect } from "vitest";
import { mergeMessageWindows } from "../useChat";

const m = (id, extra = {}) => ({ id, role: "assistant", content: id, ...extra });

/**
 * The bug this pins: ChatHistory keys on `message.id`, and a repeated id is
 * "Encountered two children with the same key" plus a message that may render
 * twice or vanish. The two halves are filtered against each other once, when an
 * older page is fetched — but the live window is replaced from the SWR cache
 * afterwards, independently, so an overlap appearing later went unnoticed.
 */
describe("mergeMessageWindows", () => {
  it("returns the window untouched when nothing older is loaded", () => {
    const window = [m("a"), m("b")];
    expect(mergeMessageWindows([], window)).toBe(window);
    expect(mergeMessageWindows(undefined, window)).toBe(window);
  });

  it("puts earlier pages before the window", () => {
    expect(mergeMessageWindows([m("a"), m("b")], [m("c")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("never repeats an id", () => {
    const merged = mergeMessageWindows([m("a"), m("b")], [m("b"), m("c")]);
    expect(merged.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(new Set(merged.map((x) => x.id)).size).toBe(merged.length);
  });

  /**
   * ⚠️ THE WINDOW'S COPY SURVIVES, NOT THE OLDER ONE. The window carries the
   * streaming, optimistic and just-persisted state — an older page is a plain
   * historical row, and preferring it would silently revert a message the owner
   * just watched finish.
   */
  it("keeps the window's copy of a message that appears in both", () => {
    const merged = mergeMessageWindows(
      [m("x", { content: "stale" })],
      [m("x", { content: "fresh" })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].content).toBe("fresh");
  });

  it("survives a window that fully swallows the older page", () => {
    const merged = mergeMessageWindows([m("a"), m("b")], [m("a"), m("b"), m("c")]);
    expect(merged.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
});
