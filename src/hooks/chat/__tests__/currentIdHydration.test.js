import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const src = readFileSync(join(process.cwd(), "src/hooks/chat/useConversations.js"), "utf8");
// Comments here NAME the pattern they forbid, so assertions run on stripped source.
const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * ⚠️ THIS GUARDS A HYDRATION CRASH, NOT A STYLE RULE.
 *
 * `currentId` decides whether the chat panel renders the idle composer or an
 * active conversation — two completely different trees. A `useState` initialiser
 * runs DURING RENDER, on the server as well as the client, so reading
 * `sessionStorage` there returns null on the server and an id on the client. The
 * server sends the idle view, the client hydrates the active view, and React
 * throws the whole tree away with "Hydration failed because the server rendered
 * HTML didn't match the client".
 *
 * Reported 2026-09-07, triggered by the welcome tutorial's dev reset doing
 * `location.href = "/home"` with a live `blot:pendingConvId` behind it — a full
 * load of a URL with no id while the key was set, which is the exact condition.
 *
 * The recovery still happens, in the effect, which is where a browser API
 * belongs. This test exists because the render-time version LOOKS like a
 * harmless optimisation (it saves one frame) and reads as obviously correct.
 */
describe("the chat's conversation id is hydration-safe", () => {
  it("initialises currentId from the URL alone", () => {
    const init = code.match(/useState\(([\s\S]*?)\);/)?.[1] ?? "";
    expect(init).toContain("initialId");
    expect(init).not.toContain("sessionStorage");
    expect(init).not.toContain("typeof window");
  });

  /**
   * The effect is what makes removing the render-time read safe, so it has to
   * keep doing the recovery — and it must CONSUME the key, or every later
   * remount would drag the reader back into a conversation they had left.
   */
  it("still recovers the pending id from sessionStorage in an effect", () => {
    expect(code).toContain('sessionStorage.getItem("blot:pendingConvId")');
    expect(code).toContain('sessionStorage.removeItem("blot:pendingConvId")');
    const read = code.indexOf('sessionStorage.getItem("blot:pendingConvId")');
    // The surviving read lives inside useEffect, after the state declaration.
    expect(read).toBeGreaterThan(code.indexOf("useEffect"));
  });
});
