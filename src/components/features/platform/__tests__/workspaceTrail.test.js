import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The back/forward trail is wired across five files that never import each
 * other, and every one of the joins fails silently. A panel that forgets to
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
const detail = read("src/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent.jsx");
const campaignTrail = read("src/components/features/ads/AdCampaign/CampaignDetailPage/useCampaignTrail.js");
const campaignsPanel = read("src/components/features/platform/panels/CampaignsPanel/CampaignsPanel.jsx");

describe("the trail covers the whole workspace", () => {
  /**
   * ⚠️ Closing the panel must not clear the trail: it carries which chat is
   * open too, so clearing here would throw away every conversation step behind
   * the panel — the owner losing their way back for having tidied the screen.
   */
  it("records closing the panel instead of ending the walk", () => {
    const fn = ctx.slice(ctx.indexOf("const closePanel = useCallback"), ctx.indexOf("const openCanvasModal"));
    expect(fn).toContain("visit(t,");
    expect(fn).not.toContain("resetPanelTrail");
    expect(fn).not.toContain("clearTrail");
  });

  /**
   * ⚠️ A null conversation is not an address. A fresh chat has no id until its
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
   * ⚠️ The chat mirrors its conversation back whatever moved it, so a switch
   * that Back asked for arrives looking exactly like the owner picking a chat
   * from the library — and would stack a step straight back to where they just
   * left.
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
   * ⚠️ A view belongs to one SUBJECT, and BOTH writers have to agree on that or
   * the trail contradicts itself. The Ad Library's search term means nothing on
   * Campaigns, and campaign A's open pane means nothing on campaign B — but a
   * tab of the campaign you are already in is the same subject, and dropping
   * the view there is what made Back leave the campaign instead of walking it.
   */
  it("keeps a view while the subject holds, in BOTH places that write one", () => {
    const rule = "view: staying ? base.view : null";
    // applyPanel (a click) and the URL restore effect (a panel's replaceState).
    expect(ctx.match(new RegExp(rule.replace(/[?]/g, "\\?"), "g")) || []).toHaveLength(2);
    expect(ctx.match(/const staying = base\.panel === panel && subjectKey\(/g) || []).toHaveLength(2);
  });

  it("refuses a view published by a panel the owner has left", () => {
    // A search can take 45 seconds and land after the owner opened Campaigns.
    for (const fn of ["recordView", "landView"]) {
      const body = ctx.slice(ctx.indexOf(`const ${fn} = useCallback`), ctx.indexOf(`const ${fn} = useCallback`) + 400);
      expect(body).toContain("if (!base || base.panel !== panel) return t;");
    }
  });

  /**
   * ⚠️ Stepping back to a place with no view is an instruction, not the absence
   * of one — "you had not searched anything here". By value it's
   * indistinguishable from "nothing to replay", so the panel has to key off
   * the counter.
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
   * ⚠️ It never hides itself when no panel is open: a chat switch is a step,
   * so there's history to walk with every panel shut — gating on activePanel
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
   * ⚠️ Country and status are the one place a replay can look like a choice.
   * They live on the shell, so a replay hands them up and waits — and the
   * settle effect then sees exactly what it sees when the owner picks a
   * country by hand. Matched on the values rather than on a timer so the two
   * are tellable apart deterministically.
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
   * ⚠️ The replay and the open-reset fight, and the reset wins by a commit:
   * children's effects run before parents', so the step restores the grid,
   * then ResearchPanel bumps openKey, then the reset wipes what the step put
   * back.
   */
  it("does not let the open reset wipe what a step just restored", () => {
    expect(tab).toContain("if (!cardOpenedThis && !openWasReplay) clearDisplay();");
    expect(research).toContain("setOpenWasReplay(seq !== replaySeqRef.current);");
    expect(research).toContain("openWasReplay={openWasReplay}");
  });

  /**
   * ⚠️ Every place on the trail is a search already paid for. Walking back
   * through three of them would buy all three again — a provider call each, 3
   * to 45 seconds each — without a cache in front of the fetch.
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

/**
 * ⚠️ Inside a campaign, the raw setter is the silent failure. Every one of these
 * is a move the owner made, and any that still calls setActiveTab /
 * setActiveView / setViewedStep directly records nothing — so Back skips the
 * whole campaign and walks out of it, which is the bug this replaced.
 */
describe("the trail walks inside a campaign, not just up to it", () => {
  it("routes every deliberate move through a chooser", () => {
    expect(detail).toContain("onTabChange={chooseTab}");
    expect(detail).toContain("onViewChange={chooseView}");
    expect(detail).toContain("setViewedStep={chooseStep}");
    expect(detail).toContain('chooseStep("launch")');
    expect(detail).toContain('chooseTab("report")');
  });

  /**
   * ⚠️ These two are the exception, and they must NOT stack. Both are reached by
   * a chat card that calls openPanel first, which already recorded the step —
   * recording again would make one click two, so Back would need pressing twice.
   */
  it("lands, rather than records, a move that came from outside the panel", () => {
    // The requested tab is handed to the hook, which lands it in the same effect
    // that handles back/forward rather than in an effect of its own — see below.
    expect(detail).toContain("requestedTab: !isDraft && VALID_TABS.includes(initialTab) ? initialTab : null");
    expect(campaignTrail).toContain("land({ tab: requestedTab })");
    const planStep = detail.slice(detail.indexOf("function onPlanStep"), detail.indexOf('addEventListener("blot:plan-step"'));
    expect(planStep).toContain("landCampaignPlace({ step })");
    expect(planStep).not.toContain("chooseStep");
  });

  /**
   * ⚠️ A step ACROSS campaigns bumps the replay AND openTick AND changes the id
   * that CampaignsPanel keys the detail on, all in one commit. The remount means
   * the replay fires before the effect that would apply it exists, and the
   * `?step=` left in the URL belongs to the campaign just left — so the trail's
   * own entry is the only honest seed.
   */
  it("seeds a remounted campaign from the trail, not from the URL", () => {
    expect(campaignsPanel).toContain("key={campaignId}");
    expect(campaignTrail).toContain("const seed = placeRef.current;");
    expect(campaignTrail).toContain("if (seed?.panel === PANEL && fits) applyView(seed.view);");
    // currentPlace changes on every record, so reading it as a dependency would
    // re-seed the panel from the entry it had just written.
    expect(campaignTrail).not.toMatch(/\}, \[[^\]]*currentPlace/);
  });

  /**
   * ⚠️ ONE effect, not two. Back across campaigns changes the id and bumps the
   * replay in the same commit; as separate effects whichever ran first would win
   * and the loser would be silently discarded.
   */
  it("orders replay, arrival and outside-open inside ONE effect", () => {
    expect(campaignTrail.match(/useEffect\(/g) || []).toHaveLength(1);
    const effect = campaignTrail.slice(campaignTrail.indexOf("useEffect(() => {"));
    expect(effect.indexOf("if (replayed")).toBeLessThan(effect.indexOf("if (arrived)"));
    expect(effect.indexOf("if (arrived)")).toBeLessThan(effect.indexOf("if (opened &&"));
    // ...and nowhere else, or the two would race to describe the same move.
    expect(detail).not.toContain("}, [navTick]);");
  });

  /**
   * ⚠️ Mirrors useBuilderNode.select: the pane that mounts reads its index off
   * the URL, so a replay has to write it BEFORE the step moves or the owner
   * lands on the ad set they were last on rather than the one Back promised.
   */
  it("restores the rail's pane before the step it belongs to", () => {
    const replay = campaignTrail.slice(campaignTrail.indexOf("if (v.step)"), campaignTrail.indexOf("setActiveTab(v.tab"));
    expect(replay.indexOf('writeIndex("adset"')).toBeLessThan(replay.indexOf("setViewedStep(v.step)"));
    expect(replay.indexOf('writeIndex("ad"')).toBeLessThan(replay.indexOf("setViewedStep(v.step)"));
  });

  it("ignores a replay meant for another panel", () => {
    expect(campaignTrail).toContain('viewReplay?.panel === PANEL');
  });
});
