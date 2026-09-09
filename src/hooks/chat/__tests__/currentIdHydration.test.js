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

  /**
   * ⚠️ AND THE RECOVERY IS ONLY FOR A REMOUNT, NEVER FOR A FRESH LANDING.
   *
   * The key and the `/home/<id>` URL are written together by
   * navigateToConversation, so the remount worth recovering is the one where the
   * address bar already names the conversation and only `useParams` disagrees.
   * A full load of a bare `/home` is the opposite case wearing the same clothes:
   * the URL agrees no conversation is open, and the leftover key is just what
   * this tab was reading last.
   *
   * sessionStorage outlives a sign-out and signing back in lands on exactly that
   * URL — so without the pathname check the first thing after a login was being
   * dragged into a stale thread under a URL that said `/home`, with the chat
   * column painting an empty conversation while that id was fetched. Reported
   * 2026-09-08 as "logging in shows a blank screen with just the chatbox".
   */
  it("recovers only when the URL still names that conversation", () => {
    expect(code).toContain("window.location.pathname === `/home/${pending}`");
    // The guard has to sit between reading the key and adopting it, or it is
    // decoration.
    const read = code.indexOf('sessionStorage.getItem("blot:pendingConvId")');
    const guard = code.indexOf("window.location.pathname === `/home/${pending}`");
    const adopt = code.indexOf("setCurrentId(pending)");
    expect(guard).toBeGreaterThan(read);
    expect(guard).toBeLessThan(adopt);
  });

  /**
   * The key is consumed either way. A stale one that survives would do the same
   * thing again on the next remount, so the removal must not have moved inside
   * the branch that adopts it.
   */
  it("consumes the key even when it declines to use it", () => {
    const remove = code.indexOf('sessionStorage.removeItem("blot:pendingConvId")');
    const guard = code.indexOf("window.location.pathname === `/home/${pending}`");
    expect(remove).toBeGreaterThan(-1);
    expect(remove).toBeLessThan(guard);
  });
});
