"use client";

import { useCallback, useEffect, useRef } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { campaignView } from "@/lib/workspace/campaignPlace";

const PANEL = "campaigns";

/**
 * Which ad set / ad pane the builder rail has selected, read from the URL.
 *
 * ⚠️ Read here rather than held in state because useBuilderNode keeps none —
 * `?adset=` and `?ad=` ARE that selection — and because `select` writes them
 * with replaceState BEFORE it moves the step, so by the time a chooser below
 * composes a view the URL already holds the index the click meant.
 */
function readIndex(key) {
  if (typeof window === "undefined") return 0;
  const n = Number(new URLSearchParams(window.location.search).get(key));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function writeIndex(key, n) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set(key, String(n));
  window.history.replaceState(null, "", url.toString());
}

/**
 * The campaign panel on the workspace back/forward trail.
 *
 * Moving inside one campaign — Campaign, Strategy, Ad sets, Ads, Launch review,
 * Report, Setup, and which ad set or ad pane the builder rail is on — is a step,
 * so the dock walks it the same way it walks panels and chats. Without this the
 * whole campaign was one place and Back left it entirely.
 *
 * Three jobs, matching what the Ad Library does with its searches:
 *   chooseTab / chooseView / chooseStep — the owner committed a move. Stacks.
 *   land                                — the panel arrived here on its own.
 *                                         Updates where they are without
 *                                         claiming they moved.
 *   the effect                          — back/forward, an arrival, or an open
 *                                         from outside, in that order.
 *
 * ⚠️ Every deliberate move must go through a chooser rather than the raw
 * setter, or that move is invisible to the trail and Back walks past it.
 */
export default function useCampaignTrail({
  campaignId,
  activeTab,
  activeView,
  viewedStep,
  showBrief,
  requestedTab,
  navTick,
  setActiveTab,
  setActiveView,
  setViewedStep,
}) {
  const { recordView, landView, viewReplay, currentPlace } = useWorkspace();

  // Read through refs so a chooser never has to be rebuilt, and composes from
  // what is true at the click rather than from a stale closure. A chooser
  // publishing state it has just set passes it in `patch`: React has not
  // flushed it here yet.
  const atRef = useRef(null);
  atRef.current = { tab: activeTab, view: activeView, step: viewedStep, showBrief };
  // Deliberately NOT an effect dependency: it changes on every record, and
  // re-running the effect on our own write would re-seed the panel from the
  // entry we just made.
  const placeRef = useRef(currentPlace);
  placeRef.current = currentPlace;

  const compose = useCallback(
    (patch = {}) =>
      campaignView({
        ...atRef.current,
        adset: readIndex("adset"),
        ad: readIndex("ad"),
        ...patch,
      }),
    [],
  );

  const land = useCallback((patch) => landView(PANEL, compose(patch)), [landView, compose]);
  const record = useCallback((patch) => recordView(PANEL, compose(patch)), [recordView, compose]);

  const chooseTab = useCallback((tab) => { setActiveTab(tab); record({ tab }); }, [setActiveTab, record]);
  const chooseView = useCallback((view) => { setActiveView(view); record({ view }); }, [setActiveView, record]);
  const chooseStep = useCallback((step) => { setViewedStep(step); record({ step }); }, [setViewedStep, record]);

  /**
   * Put the panel into a view the trail is handing it. Nothing is recorded: the
   * entry being applied is already where the trail says the owner is.
   */
  const applyView = useCallback((v) => {
    // A place recorded before this panel showed anything in particular — its
    // opening state, which is the brief's root step and the live campaign's own
    // tab.
    if (!v) {
      setViewedStep(null);
      setActiveTab("campaign");
      setActiveView("campaign");
      return;
    }
    if (v.step) {
      // Before the step, mirroring useBuilderNode.select — the pane that mounts
      // reads its index off the URL, so it has to be there first.
      if (v.step === "adsets") writeIndex("adset", v.adset ?? 0);
      if (v.step === "creative") writeIndex("ad", v.ad ?? 0);
      setViewedStep(v.step);
      return;
    }
    setActiveTab(v.tab || "campaign");
    setActiveView(v.view || "campaign");
  }, [setActiveTab, setActiveView, setViewedStep]);

  const replaySeqRef = useRef(viewReplay?.seq ?? 0);
  // null, not the current value, so the first run counts as arriving. Shape, not
  // id: `showBrief` settles a tick after the campaign row loads, and a draft that
  // landed as a live campaign would leave the trail describing tabs the owner
  // cannot see.
  const shapeRef = useRef(null);
  const tickRef = useRef(null);

  /**
   * ⚠️ ONE effect for all three, and the order inside it is the whole point.
   * Back across campaigns changes the id, bumps the replay AND bumps openTick in
   * the same commit. As separate effects whichever ran last would win, and two
   * of the three would be writing a view composed from state the other had
   * already invalidated — the screen showing one place and the trail recording
   * another.
   */
  useEffect(() => {
    const seq = viewReplay?.seq ?? 0;
    const replayed = seq !== replaySeqRef.current;
    replaySeqRef.current = seq;

    const shape = `${campaignId || ""}|${showBrief ? "brief" : "live"}`;
    const arrived = shape !== shapeRef.current;
    shapeRef.current = shape;

    const tick = navTick ?? 0;
    const opened = tick !== tickRef.current;
    tickRef.current = tick;

    // 1. Back or forward. It knows exactly where the owner asked to be.
    if (replayed && viewReplay?.panel === PANEL) {
      applyView(viewReplay.view);
      return;
    }

    // 2. Arriving on a campaign.
    //
    // ⚠️ THE TRAIL SEEDS US, NOT THE URL. CampaignsPanel keys this component on
    // campaignId, so a step ACROSS campaigns remounts it and the replay that
    // came with that step fired before this effect existed — while the `?step=`
    // still in the URL belongs to the campaign just left. currentPlace holds the
    // entry that step landed on, so it is the honest seed. With nothing recorded
    // there yet (a plain open), say where we opened instead.
    if (arrived) {
      const seed = placeRef.current;
      // ⚠️ And only a seed of the right SHAPE. A draft that resolved a tick after
      // the row loaded was landed as a live campaign, so its entry describes tabs
      // the brief does not have — replaying that would put the trail a screen
      // away from what is rendered.
      const fits = seed?.view && (showBrief ? "step" in seed.view : "tab" in seed.view);
      if (seed?.panel === PANEL && fits) applyView(seed.view);
      else land();
      return;
    }

    // 3. An open from outside asked for a tab — the chat's "View report" card
    //    while this campaign is already open. Land, never record: that openPanel
    //    already stacked the step, and recording would make one click two.
    if (opened && requestedTab) {
      setActiveTab(requestedTab);
      land({ tab: requestedTab });
    }
  }, [campaignId, showBrief, navTick, requestedTab, viewReplay, applyView, land, setActiveTab]);

  return { chooseTab, chooseView, chooseStep, land };
}
