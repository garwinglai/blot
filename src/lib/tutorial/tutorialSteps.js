/**
 * The welcome tutorial, as data.
 *
 * ⚠️ NOTHING HERE TOUCHES THE NETWORK, THE CLOCK OR REACT. The API route and the
 * client both import this file, which is the only reason "what is unlocked" can
 * be one answer instead of two that drift. A drift would show as a panel the
 * rail says is open and applyPanel refuses.
 *
 * ⚠️ THE TUTORIAL IS THREE TASKS, NOT A SEQUENCE (owner's call 2026-10-08). The
 * old one walked a fixed list (pull products, open Brand, fill margins, connect
 * Meta, pick a task) with chat locked until the end, and both real accounts that
 * met it stalled at products and never sent a message. Now the owner lands on an
 * intro (Connect Meta, pick a task, Skip) and, in the tutorial, does the three
 * things Blot is for, in any order: make an ad, analyze a campaign, build a
 * campaign. Chat is open the whole time.
 *
 * ⚠️ A TASK IS DONE ON EVIDENCE, NEVER ON A CLICK. `signals.adMade`,
 * `analysisDone` and `campaignBuilt` come from rows the work itself writes,
 * newer than the tutorial's start (see api/tutorial). The old activation flags
 * ticked on a press, so a list could be finished without doing anything.
 */

/**
 * The feature ids the tutorial gates. These ARE the panel ids from
 * WorkspaceContext.VALID_PANELS, plus the chrome affordances that are not panels,
 * so `isUnlocked(panel)` needs no translation table.
 */
export const FEATURE = {
  RAIL: "rail",
  CHAT: "chat",
  NEW_CHAT: "newchat",
  HISTORY: "history",
  BRANDKIT: "brandkit",
  ASSETS: "assets",
  RESEARCH: "research",
  PRODUCTS: "products",
  LANDING: "landing",
  INTEGRATIONS: "integrations",
  CAMPAIGNS: "campaigns",
  SETTINGS: "settings",
};

/**
 * Open whatever the tutorial is doing.
 *
 * ⚠️ SETTINGS IS HOW SOMEBODY PAYS US. Checkout, the billing portal's return_url
 * and a failed integration connect all land on `?panel=settings`, so locking it
 * can strand someone between an expired trial and the payment screen.
 *
 * ⚠️ CHAT AND HISTORY ARE OPEN TOO (owner's call 2026-10-08: "they should be
 * able to actually access Blot"). The tutorial guides, it does not hold the
 * product hostage.
 *
 * ⚠️ NEW CHAT IS NOT (owner's call 2026-10-10). Each task already opens a chat of
 * its own, so a blank one mid-tutorial only strands the owner outside the task
 * strip. It opens when the tutorial is finished or skipped.
 */
export const ALWAYS_OPEN = new Set([
  FEATURE.SETTINGS, FEATURE.RAIL, FEATURE.CHAT, FEATURE.HISTORY,
]);

/** Also open while the tutorial is on, because the intro offers Connect Meta. */
const GATE_OPEN = new Set([...ALWAYS_OPEN, FEATURE.INTEGRATIONS]);

/** The three tasks, in the order they are offered. */
export const TASK_IDS = ["ad", "analysis", "campaign"];

/**
 * What each task opens: `start` when the owner begins it, so the panels it sends
 * them to are reachable, and `done` once it has produced its result.
 */
export const TASK_UNLOCKS = {
  ad: { start: [FEATURE.PRODUCTS], done: [FEATURE.ASSETS, FEATURE.RESEARCH, FEATURE.BRANDKIT] },
  analysis: { start: [FEATURE.CAMPAIGNS], done: [] },
  campaign: { start: [FEATURE.PRODUCTS, FEATURE.CAMPAIGNS], done: [FEATURE.BRANDKIT] },
};

/** The topics a task introduces once in full and afterwards in brief. */
export const INTRO_KEYS = ["meta", "products", "brandkit", "auto_agent", "creatives"];

/**
 * Panels recorded as visited once opened: the glow stops pointing at a panel
 * the owner has found, and the checklist ticks Brand Kit and the auto-agent on
 * it. `auto_agent` is a page, not a panel: Settings on its Auto Agent tab (see
 * visitKeyFor).
 */
export const VISIT_KEYS = [
  FEATURE.BRANDKIT, FEATURE.PRODUCTS, FEATURE.ASSETS, FEATURE.RESEARCH, FEATURE.CAMPAIGNS, FEATURE.INTEGRATIONS,
  "auto_agent",
];

/** What an open panel counts as a visit to, or null when it counts as none. */
export function visitKeyFor(panel, panelData) {
  if (panel === FEATURE.SETTINGS && panelData?.tab === "scheduler") return "auto_agent";
  return VISIT_KEYS.includes(panel) ? panel : null;
}

/**
 * `task_conversations` maps each task (ad, analysis, campaign) to the chat it
 * runs in. See tutorialTaskOf and /api/tutorial/choice.
 */
const EMPTY = { tasks_started: {}, tasks_skipped: {}, introduced: {}, visited: {}, done: {}, task_conversations: {} };

/**
 * The stored progress, in the current shape.
 *
 * ⚠️ AN ACCOUNT HALFWAY THROUGH THE OLD TUTORIAL IS MOVED TO "SKIPPED". It gets
 * the tips checklist and is never locked under rules it never saw. One that
 * FINISHED the old tutorial counts as done, checklist and all.
 */
export function normalizeProgress(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.version === 2) return { ...EMPTY, ...raw };
  return {
    ...EMPTY,
    version: 2,
    legacy: true,
    started_at: raw.started_at || null,
    conversation_id: raw.conversation_id || null,
    mode: raw.completed_at ? "tutorial" : "skipped",
    completed_at: raw.completed_at || null,
    checklist_dismissed_at: raw.completed_at || null,
  };
}

/** A fresh enrolment. */
export function newProgress(now) {
  return { ...EMPTY, version: 2, started_at: now, mode: null };
}

/** Is the tutorial holding anything shut? On at the intro and during the tutorial. */
export function isGated(progress) {
  return Boolean(progress?.started_at) && !progress?.completed_at && progress?.mode !== "skipped";
}

/** Which of the three tasks have produced their result. */
export function tasksDone(signals = {}) {
  return { ad: Boolean(signals.adMade), analysis: Boolean(signals.analysisDone), campaign: Boolean(signals.campaignBuilt) };
}

/**
 * Done or skipped. A task can be impossible rather than unfinished (no Meta
 * account to analyze, nothing on it yet), so the owner can set it aside and the
 * tutorial can still end.
 */
export function tasksFinished(progress, signals = {}) {
  const done = tasksDone(signals);
  return Object.fromEntries(TASK_IDS.map((id) => [id, done[id] || Boolean(progress?.tasks_skipped?.[id])]));
}

export function allTasksDone(signals = {}, progress = null) {
  const finished = tasksFinished(progress, signals);
  return TASK_IDS.every((id) => finished[id]);
}

/** The task in hand: the last one started that has not finished, or null. */
export function activeTask(progress, signals = {}) {
  const finished = tasksFinished(progress, signals);
  const started = Object.entries(progress?.tasks_started || {})
    .filter(([id]) => !finished[id])
    .sort(([, a], [, b]) => String(b).localeCompare(String(a)));
  return started[0]?.[0] || null;
}

/**
 * Everything the owner may reach right now. `null` means no gate at all.
 *
 * ⚠️ NULL IS NOT THE SAME AS AN EMPTY SET. Skipped and finished accounts get
 * null, which opens everything, including features no task names.
 */
export function unlockedFeatures(progress, signals = {}) {
  if (!isGated(progress)) return null;
  const set = new Set(GATE_OPEN);
  if (progress.mode !== "tutorial") return set;
  const done = tasksDone(signals);
  for (const id of TASK_IDS) {
    if (progress.tasks_started?.[id] || done[id]) TASK_UNLOCKS[id].start.forEach((f) => set.add(f));
    if (done[id]) TASK_UNLOCKS[id].done.forEach((f) => set.add(f));
  }
  return set;
}

/**
 * What should glow: the panels the task in hand sends the owner to, and the
 * panels a finished task just opened, until each has been visited. Lighting
 * everything reachable would say nothing about "go here next".
 */
export function highlightFeatures(progress, signals = {}) {
  if (!isGated(progress) || progress.mode !== "tutorial") return new Set();
  const done = tasksDone(signals);
  const out = new Set();
  const id = activeTask(progress, signals);
  if (id) TASK_UNLOCKS[id].start.forEach((f) => out.add(f));
  // The analysis task starts at Meta when it is not connected yet.
  if (id === "analysis" && !signals.metaConnected) out.add(FEATURE.INTEGRATIONS);
  for (const t of TASK_IDS) if (done[t]) TASK_UNLOCKS[t].done.forEach((f) => out.add(f));
  for (const f of [...out]) if (progress.visited?.[f]) out.delete(f);
  return out;
}

/**
 * The tips checklist for someone who skipped, each item ticked by evidence.
 * Copy lives in tutorialScript (CHECKLIST_COPY), keyed by these ids.
 */
export const CHECKLIST = [
  { id: "brandkit", panel: FEATURE.BRANDKIT, done: (p) => Boolean(p?.visited?.brandkit) },
  { id: "products", panel: FEATURE.PRODUCTS, done: (p, s) => Boolean(s.hasProducts) },
  { id: "campaign", panel: FEATURE.CAMPAIGNS, done: (p, s) => Boolean(s.campaignBuilt || s.hasCampaigns) },
  { id: "analysis", panel: FEATURE.CAMPAIGNS, done: (p, s) => Boolean(s.analysisDone) },
  /**
   * ⚠️ A VISIT, NOT AN AGENT (owner's call 2026-10-09). An agent can be set up
   * from a campaign, an analysis or this page, so the row's job is to show where
   * they all live. Settings, on the Auto Agent tab.
   */
  { id: "auto_agent", panel: FEATURE.SETTINGS, data: { tab: "scheduler" }, done: (p) => Boolean(p?.visited?.auto_agent) },
  // An ad made in chat, and only that. The row opens a new chat to make one in.
  { id: "creatives", action: "new_chat", done: (p, s) => Boolean(s.adMade) },
];

/**
 * Businesses with no shelf to pull from: a service, software or an app adds what
 * it sells by hand. Nothing pulls products for them, at signup or on the step.
 * Keyed by resolveBusinessType.
 */
export const OFFER_TYPES = new Set(["local_service", "saas", "app"]);

/** Does the floating checklist show? Skipped, not hidden for good, not finished. */
export function showsChecklist(progress, signals = {}) {
  if (progress?.mode !== "skipped" || progress?.checklist_dismissed_at) return false;
  return !CHECKLIST.every((item) => item.done(progress, signals));
}

/**
 * Can a skipped tutorial be picked back up? Only while a task is left to do.
 *
 * ⚠️ NOT FOR A LEGACY ACCOUNT. It was moved to "skipped" from the old tutorial
 * and never saw this one, so there is nothing of it to resume.
 */
export function canResume(progress, signals = {}) {
  if (progress?.mode !== "skipped" || !progress.started_at || progress.completed_at || progress.legacy) return false;
  return !allTasksDone(signals, progress);
}

/**
 * Must the chat surface hold, because a walkthrough is expected but cannot be
 * drawn yet?
 *
 * ⚠️ EVERY TRUE HERE MUST BE ENDED BY SOMETHING THAT ALWAYS ARRIVES. `answered`
 * is set by any settled fetch including a failed one, and the `conversationId`
 * clause additionally requires `active`, so a finished account, a network blip
 * and an impersonated visit all fall through to the ordinary product.
 */
export function isTutorialSettling({ hinted, active, answered, conversationId }) {
  if (!hinted && !active) return false;
  return !answered || (active && !conversationId);
}

/**
 * The order a typed block reveals itself in: prose, then any list, then the
 * prose that closes it.
 */
export function nextRevealStage(from, { hasList, hasTail }) {
  if (from === "lines" && hasList) return "bullets";
  if (from !== "tail" && hasTail) return "tail";
  return "done";
}
