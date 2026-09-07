import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The back/forward trail is wired across five files that never import each
 * other, and every one of the joins fails SILENTLY. A panel that forgets to
 * record leaves a step off the stack; a recorder that fires on a replay puts the
 * owner in a loop; a dock rendered in the wrong tree disappears exactly when the
 * history it walks gets interesting. Nothing throws in any of those cases — the
 * button is just quietly wrong.
 *
 * The transition rules themselves are pure and tested directly in
 * lib/workspace/__tests__/panelTrail.test.js. These are the joins.
 */
const read = (p) => readFileSync(resolve(process.cwd(), p), "utf8");

const ctx = read("src/contexts/WorkspaceContext.jsx");
const dock = read("src/components/features/platform/PanelNavDock.jsx");
const shell = read("src/components/features/platform/WorkspaceShell.jsx");
const panel = read("src/components/features/platform/ContextPanel.jsx");
const tab = read("src/components/features/platform/panels/ResearchPanel/AdLibraryTab.jsx");
const research = read("src/components/features/platform/panels/ResearchPanel/ResearchPanel.jsx");

describe("the trail covers the whole workspace", () => {
  /**
   * ⚠️ CLOSING USED TO CLEAR BOTH STACKS. That was right while the trail WAS the
   * panel stack. It now carries which chat is open, so clearing here would throw
   * away every conversation step behind the panel — the owner losing their way
   * back for having tidied the screen.
   */
  it("records closing the panel instead of ending the walk", () => {
    const fn = ctx.slice(ctx.indexOf("const closePanel = useCallback"), ctx.indexOf("const openCanvasModal"));
    expect(fn).toContain("visit(t,");
    expect(fn).not.toContain("resetPanelTrail");
    expect(fn).not.toContain("clearTrail");
  });

  /**
   * ⚠️ A NULL CONVERSATION IS NOT AN ADDRESS. A fresh chat has no id until its
   * first message saves, and New chat goes back to having none — recording
   * either would put a step on the stack that openConversation refuses to open,
   * and Back would go dead on it.
   */
  it("never stacks a step onto or out of an unsaved chat", () => {
    const fn = ctx.slice(
      ctx.indexOf("const syncActiveConversation = useCallback"),
      ctx.indexOf("const resetPanelTrail"),
    );
    expect(fn).toContain("if (!next || !base.convId || replaying) return land(t,");
    expect(fn).toContain("return visit(t,");
  });

  /**
   * ⚠️ THE CHAT MIRRORS ITS CONVERSATION BACK WHATEVER MOVED IT, so a switch that
   * Back asked for arrives looking exactly like the owner picking a chat from
   * the library — and would stack a step straight back to where they just left.
   */
  it("tells a replayed chat switch apart from a chosen one", () => {
    expect(ctx).toContain("replayConvRef.current = entry.convId");
    expect(ctx).toContain("const replaying = replayConvRef.current === next;");
  });

  it("hands the chat its recorder under the name the chat already calls", () => {
    // useChatOrchestration was not changed for any of this: the one funnel every
    // conversation change already went through is the one that records.
    expect(ctx).toContain("setActiveConversationId: syncActiveConversation");
    const chat = read("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");
    expect(chat).toContain("setActiveConversationId(currentId ?? null)");
  });

  /**
   * ⚠️ A VIEW BELONGS TO ONE PANEL. The Ad Library's search term means nothing on
   * Campaigns, and carrying it across would make two visits to Campaigns look
   * like different places for a reason nobody can see.
   */
  it("drops a panel's view when the panel changes and keeps it when it does not", () => {
    expect(ctx).toContain("view: base.panel === panel ? base.view : null");
  });

  it("refuses a view published by a panel the owner has left", () => {
    // A search can take 45 seconds and land after the owner opened Campaigns.
    for (const fn of ["recordView", "landView"]) {
      const body = ctx.slice(ctx.indexOf(`const ${fn} = useCallback`), ctx.indexOf(`const ${fn} = useCallback`) + 400);
      expect(body).toContain("if (!base || base.panel !== panel) return t;");
    }
  });

  /**
   * ⚠️ STEPPING BACK TO A PLACE WITH NO VIEW IS AN INSTRUCTION, not the absence
   * of one — "you had not searched anything here". By value it is indistinguishable
   * from "nothing to replay", so the panel has to key off the counter.
   */
  it("bumps the replay counter even when there is no view to replay", () => {
    expect(ctx).toContain("setViewReplay((v) => ({ seq: v.seq + 1,");
  });
});

describe("the dock outlives the panel it used to live in", () => {
  it("renders in the shell, not inside ContextPanel", () => {
    expect(shell).toContain("<PanelNavDock />");
    expect(panel).not.toContain("<PanelNavDock />");
    expect(panel).not.toContain('from "./PanelNavDock"');
  });

  /**
   * ⚠️ IT NO LONGER HIDES ITSELF WHEN NO PANEL IS OPEN. A chat switch is a step,
   * so there is history to walk with every panel shut — gating on activePanel
   * would strand the owner with a stack and no way to move along it.
   */
  it("shows whenever the trail has somewhere to go", () => {
    expect(dock).toContain("if (!previousPlace && !nextPlace) return null;");
    expect(dock).not.toContain("!activePanel ||");
  });

  it("names what changes rather than where it lands", () => {
    // "Back to Creatives" is useless on a step that does not leave Creatives.
    expect(dock).toContain("describePlace(previousPlace, currentPlace)");
    expect(dock).toContain("describePlace(nextPlace, currentPlace)");
  });
});

describe("the Ad Library publishes its own steps", () => {
  it("records every committed action and nothing else", () => {
    for (const handler of [
      "const handleSubmitQuery",
      "const handlePickBusiness",
      "const handleFormatChange",
      "const handleMaxDaysChange",
      "const handleSortChange",
    ]) {
      const body = tab.slice(tab.indexOf(handler), tab.indexOf(handler) + 700);
      expect(body, `${handler} must record a step`).toContain("recordSearchView(");
    }
  });

  it("wires the free controls through the recording handlers, not the raw setters", () => {
    expect(tab).toContain("onFormatChange={handleFormatChange}");
    expect(tab).toContain("onMaxDaysChange={handleMaxDaysChange}");
    expect(tab).toContain("onSortChange={handleSortChange}");
  });

  /**
   * ⚠️ COUNTRY AND STATUS ARE THE ONE PLACE A REPLAY CAN LOOK LIKE A CHOICE. They
   * live on the shell, so a replay hands them up and waits — and the settle
   * effect then sees exactly what it sees when the owner picks a country by hand.
   * Matched on the values rather than on a timer so the two are tellable apart
   * deterministically.
   */
  it("does not record the filter change its own replay caused", () => {
    expect(tab).toContain("pendingReplayFiltersRef.current = { country: v.country, status: v.status }");
    expect(tab).toContain("if (echo && echo.country === f.country && echo.status === f.status)");
  });

  it("ignores a replay meant for another panel, but still banks its seq", () => {
    const fn = tab.slice(tab.indexOf("const replaySeqRef"), tab.indexOf("const replaySeqRef") + 900);
    // Banked BEFORE the panel check, or a later step into this panel would look
    // like one already handled and would not replay at all.
    expect(fn.indexOf("replaySeqRef.current = seq;"))
      .toBeLessThan(fn.indexOf('if (viewReplay.panel !== "research") return;'));
  });

  /**
   * ⚠️ THE REPLAY AND THE OPEN-RESET FIGHT, AND THE RESET WINS BY A COMMIT.
   * Children's effects run before parents': the step restores the grid, then
   * ResearchPanel bumps openKey, then the reset wipes what the step put back.
   */
  it("does not let the open reset wipe what a step just restored", () => {
    expect(tab).toContain("if (!cardOpenedThis && !openWasReplay) clearDisplay();");
    expect(research).toContain("setOpenWasReplay(seq !== replaySeqRef.current);");
    expect(research).toContain("openWasReplay={openWasReplay}");
  });

  /**
   * ⚠️ EVERY PLACE ON THE TRAIL IS A SEARCH ALREADY PAID FOR. Walking back
   * through three of them would buy all three again — a provider call each, 3 to
   * 45 seconds each — without a cache in front of the fetch.
   */
  it("serves a replayed search from the session cache instead of re-buying it", () => {
    const fn = tab.slice(tab.indexOf("const handleSearch = useCallback"), tab.indexOf("Changing a filter re-runs"));
    expect(fn).toContain("const hit = searchCacheRef.current.get(key);");
    // Checked before the spinner, so a hit never flashes a skeleton over ads we
    // already hold.
    expect(fn.indexOf("const hit = searchCacheRef.current.get(key);"))
      .toBeLessThan(fn.indexOf("setSearching(true);"));
    // ...and paging writes back, or stepping away and back would serve page one
    // of a wall the owner had scrolled forty ads down.
    expect(tab).toContain("cacheSearch(\n        researchCacheKey({");
  });
});
