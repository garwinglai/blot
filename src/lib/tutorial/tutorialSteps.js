/**
 * The welcome tutorial, as data.
 *
 * ⚠️ NOTHING HERE TOUCHES THE NETWORK, THE CLOCK OR REACT. The API route and the
 * client both import this file, which is the only reason "what is unlocked" can
 * be one answer instead of two that drift. The same mistake the onboarding step
 * list was written to avoid (see lib/onboarding/steps.js) applies twice as hard
 * here, because a drift between the two copies would show as a panel the rail
 * says is open and applyPanel refuses.
 *
 * ⚠️ THERE IS NO STORED STEP COUNTER, DELIBERATELY. `step` is derived from what
 * has actually been done, so a write that lands out of order, a second tab, or a
 * step whose condition is met by something outside the tutorial (Meta connected
 * from Settings) can never leave the pointer somewhere the evidence disagrees
 * with. The one thing a counter buys — "furthest reached" — is exactly the thing
 * that would be wrong after a reset.
 */

/**
 * The feature ids the tutorial gates. These ARE the panel ids from
 * WorkspaceContext.VALID_PANELS, plus the three chrome affordances that are not
 * panels, so `isUnlocked(panel)` needs no translation table.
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
 * The steps, in order.
 *
 * `unlocks` is what the step needs REACHABLE IN ORDER TO BE PERFORMED, not what
 * finishing it earns — "click Brand in the menu" is impossible while Brand is
 * locked. So a feature opens when its step becomes current, and everything
 * before it stays open behind them.
 *
 * `parts` is a step that is several checkable rows at once. Done when all of
 * them are.
 *
 * `skippable` marks the three steps that can genuinely be impossible rather than
 * merely unfinished: no website on file, a refused analysis, a Meta account that
 * will not connect. The navigation steps are not skippable because there is
 * nothing to fail — the panel is right there.
 */
export const TUTORIAL_STEPS = [
  { id: "site_scan", unlocks: [], skippable: true },
  { id: "page_scan", unlocks: [], skippable: true },
  { id: "rail_hover", unlocks: [FEATURE.RAIL] },
  { id: "brand", unlocks: [FEATURE.BRANDKIT] },
  {
    id: "creatives",
    unlocks: [FEATURE.ASSETS, FEATURE.RESEARCH],
    parts: ["mine", "templates", "competitors"],
  },
  { id: "products", unlocks: [FEATURE.PRODUCTS] },
  /**
   * ⚠️ THE ONLY STEP BLOT CANNOT SEE THE OWNER FINISH. Every other step is a
   * panel opening or a connection appearing; this one is three fields edited
   * inside a panel, on any of N products, possibly over several sittings. There
   * is no honest signal for "they have set enough of them", so this step ends on
   * a Done button and takes the owner's word for it. Watching for a non-null
   * margin would tick on a product they were not thinking about.
   *
   * It re-declares PRODUCTS so the rail row keeps glowing while they are in
   * there — `unlocks` is a union, so naming it twice costs nothing.
   */
  { id: "product_details", unlocks: [FEATURE.PRODUCTS] },
  { id: "landing", unlocks: [FEATURE.LANDING] },
  /**
   * ⚠️ STILL `skippable`, EVEN THOUGH THE SKIP IS NOW ALMOST NEVER OFFERED. The
   * card only shows it after a connect attempt actually fails — dangling an exit
   * beside an untouched button teaches people to take it, and this is the step
   * everything else waits on. But the route's allowlist has to keep accepting the
   * skip, or the one person whose Meta account genuinely will not connect is
   * trapped in a tutorial with no way past it.
   */
  { id: "meta", unlocks: [FEATURE.INTEGRATIONS], skippable: true },
  { id: "campaigns", unlocks: [FEATURE.CAMPAIGNS] },
  /**
   * ⚠️ THE GATE COMES OFF ON A DELIBERATE CLICK, NOT ON THE LAST STEP TICKING.
   * Without this the tutorial simply stopped being active the instant `campaigns`
   * was done, and the moment the whole walkthrough builds toward — chat opening —
   * happened while the owner was looking at a panel, with no idea it had
   * happened. Making it its own step buys the last message somewhere to live and
   * turns the unlock into something they DO.
   *
   * It unlocks nothing itself: by here every panel is already open and only the
   * composer, New chat and History are still held.
   */
  { id: "unlock", unlocks: [] },
];

export const TUTORIAL_STEP_IDS = TUTORIAL_STEPS.map((s) => s.id);

/**
 * Features the tutorial must NEVER hold shut, whatever step the owner is on.
 *
 * ⚠️ SETTINGS IS HOW SOMEBODY PAYS US, AND LOCKING IT WAS A REAL BUG, NOT A
 * HYPOTHETICAL. Every trial in this product ends, and the paywall's route to
 * checkout, the billing portal's return_url, and `/settings?error=…` from a
 * failed integration connect all land on `?panel=settings` — which applyPanel
 * would have refused for the whole walkthrough. An onboarding flow that can
 * strand someone between an expired trial and the payment screen is worse than
 * one nobody finishes.
 */
export const ALWAYS_OPEN = new Set([FEATURE.SETTINGS]);

/** Every key a client is allowed to mark done, so the route can allowlist writes. */
export const DONE_KEYS = TUTORIAL_STEPS.flatMap((s) =>
  s.parts ? s.parts.map((p) => `${s.id}_${p}`) : [s.id],
);

/** The steps a client is allowed to skip. */
export const SKIPPABLE_STEP_IDS = TUTORIAL_STEPS.filter((s) => s.skippable).map((s) => s.id);

const emptyProgress = { done: {}, skipped: {} };

function normalize(progress) {
  return {
    done: progress?.done || emptyProgress.done,
    skipped: progress?.skipped || emptyProgress.skipped,
  };
}

/**
 * Is this step finished?
 *
 * ⚠️ `meta` IS THE ONE STEP THE TUTORIAL DOES NOT OWN THE ANSWER TO. A
 * connection made in Settings, in another tab, or before the tutorial existed is
 * just as connected, so the live signal counts on its own — the recorded flag is
 * only a cache of it. Everything else is a click this flow watched happen.
 */
export function isStepDone(step, progress, signals = {}) {
  const { done, skipped } = normalize(progress);
  if (skipped[step.id]) return true;
  if (step.id === "meta" && signals.metaConnected) return true;
  /**
   * ⚠️ THE SECOND STEP ANSWERED BY EVIDENCE RATHER THAN BY A CLICK. This used to
   * end on a Done button, on the reasoning that "they have filled in enough
   * fields" had no honest signal — but the fields ARE the signal, and a button
   * that takes the owner's word for it ticks just as readily when they press it
   * without going near the panel. Now the step closes when a product actually
   * carries a margin and a type. See hasProductDetails in api/tutorial.
   */
  if (step.id === "product_details" && signals.hasProductDetails) return true;
  /**
   * ⚠️ OPENING THE PANEL IS NOT ENOUGH WHEN THERE IS NOTHING IN IT. Normally the
   * scrape has already filled Products and this is just "go and look", so the
   * recorded click carries it. But when the scrape found nothing, the step's job
   * changes: the walkthrough asks them to add one by hand, and ticking on the
   * panel opening would walk them straight past it into a campaign with no
   * product to advertise. Both conditions, so the ordinary path is unaffected.
   */
  if (step.id === "products") return Boolean(done.products) && Boolean(signals.hasProducts);
  if (step.parts) return step.parts.every((p) => Boolean(done[`${step.id}_${p}`]));
  return Boolean(done[step.id]);
}

/**
 * The step the owner is on — the first one that is not finished.
 * `null` means every step is behind them and the tutorial is ready to complete.
 */
export function currentStepId(progress, signals = {}) {
  const step = TUTORIAL_STEPS.find((s) => !isStepDone(s, progress, signals));
  return step ? step.id : null;
}

/**
 * Which steps have been REVEALED — everything finished, plus the one in hand.
 * The transcript renders exactly this, so a reload replays the same script.
 */
export function revealedStepIds(progress, signals = {}) {
  const current = currentStepId(progress, signals);
  if (!current) return TUTORIAL_STEP_IDS;
  return TUTORIAL_STEP_IDS.slice(0, TUTORIAL_STEP_IDS.indexOf(current) + 1);
}

/**
 * Everything the owner may reach right now.
 *
 * ⚠️ A FINISHED TUTORIAL UNLOCKS EVERYTHING, INCLUDING FEATURES NO STEP NAMES.
 * Deriving the set purely from `unlocks` would leave a completed account
 * permanently unable to open anything the walkthrough never happened to visit.
 * The completion branch is what makes the lock a phase rather than a permanent
 * property of the account.
 */
export function unlockedFeatures(progress, signals = {}) {
  if (!progress || progress.completed_at) return null; // null = no gate at all
  const current = currentStepId(progress, signals);
  if (!current) return null; // every step done — the gate is over
  const upto = TUTORIAL_STEP_IDS.indexOf(current);
  const set = new Set(ALWAYS_OPEN);
  for (let i = 0; i <= upto; i++) {
    for (const f of TUTORIAL_STEPS[i].unlocks) set.add(f);
  }
  return set;
}

/**
 * The step a panel opening finishes, if any.
 *
 * ⚠️ ONE MAP, BECAUSE THERE ARE TWO DOORS TO EVERY NAVIGATION STEP. The owner
 * can click the row in the chat or the row in the rail, and both have to tick
 * the same box — the walkthrough is teaching them the rail, so insisting they
 * use the chat row would be teaching the wrong thing. Deriving it here means the
 * rule is stated once and both doors are covered by whoever watches activePanel.
 */
export function stepKeyForPanel(panel, data) {
  if (panel === "brandkit") return "brand";
  if (panel === "products") return "products";
  if (panel === "landing") return "landing";
  // ⚠️ NOT `plan`. WorkspaceContext.resolvePanel rewrites that alias to
  // "campaigns" before activePanel is ever set, so this only ever sees the
  // resolved id — and matching on the alias too would be dead code that reads
  // like a supported path.
  if (panel === "campaigns") return "campaigns";
  // Competitor ads is the `research` panel rendered as the third Creatives tab.
  if (panel === "research") return "creatives_competitors";
  // CreativesPanel falls back to "mine" for anything it does not recognise, so
  // this has to fall back the same way or a bare open would tick nothing.
  if (panel === "assets") return data?.tab === "templates" ? "creatives_templates" : "creatives_mine";
  return null;
}

/**
 * What should be blinking right now.
 *
 * ⚠️ THE CURRENT STEP'S FEATURES, NOT THE WHOLE UNLOCKED SET. Lighting up
 * everything reachable is the same as lighting up nothing — the point of the
 * blink is "go here next", and a rail with four glowing rows does not say that.
 * A step with no feature of its own (the two background jobs) lights nothing,
 * because its button is in the chat.
 *
 * ⚠️ ALL OF THEM, THOUGH, WHICH USED TO BE `unlocks[0]`. The Creatives step is
 * three rows across TWO panels — My creatives and Ad templates are `assets`,
 * Competitor ads is `research` — so taking only the first left the third row
 * dark while its two siblings glowed, reading as "this one is not ready yet"
 * rather than as one step with three parts. Every id here belongs to the step
 * the owner is on, so this is still "go here next", not "go anywhere".
 *
 * @returns {Set<string>} possibly empty, never null.
 */
export function highlightFeatures(progress, signals = {}) {
  const current = currentStepId(progress, signals);
  if (!current) return new Set();
  const step = TUTORIAL_STEPS.find((s) => s.id === current);
  return new Set(step?.unlocks || []);
}

/**
 * How much of the transcript may be on screen, given what is still typing.
 *
 * ⚠️ COMPLETING A STEP REVEALS TWO THINGS AT ONCE: the next step, and this step's
 * debrief. Rendering both meant Blot described the panel the owner had just
 * opened while simultaneously introducing the next one, two streams of text
 * racing in the same column. Everything after the first block that is still
 * typing waits its turn.
 *
 * ⚠️ UNKNOWN COUNTS AS BUSY, WHICH IS THE WHOLE RELIABILITY OF THIS. A block that
 * has not reported is one whose layout effect has not run yet, so treating
 * silence as settled would let the block after it paint for a frame first. Only
 * an explicit `false` opens the gate.
 *
 * ⚠️ `pastedThrough` SUPPRESSES SILENCE, NOT A REPORT. An earlier version skipped
 * those blocks outright, and the bug that hid in it is the whole reason this note
 * is long: the LAST pasted block is the current step, so it is precisely the one
 * about to produce a debrief. Connecting Meta is a full-page OAuth round trip, so
 * the owner comes back with everything pasted — and from then on every debrief
 * raced the next step, which is the symptom this function was written to cure.
 * An explicit `true` therefore holds the queue at any index; only silence is
 * treated differently, and only so a reload does not cascade one block per frame.
 *
 * @param {string[]} revealed Step ids, in order.
 * @param {Record<string, boolean>} busy Reported per step id.
 * @param {number} pastedThrough How many steps were already on screen at arrival.
 * @returns {string[]} The prefix that may render.
 */
export function visibleTranscriptIds(revealed, busy = {}, pastedThrough = 0) {
  const firstBusy = revealed.findIndex(
    (id, i) => busy[id] === true || (busy[id] === undefined && i >= pastedThrough),
  );
  return firstBusy === -1 ? revealed : revealed.slice(0, firstBusy + 1);
}

/**
 * Has the whole transcript finished having its say?
 *
 * ⚠️ THE ENDING IS GATED ON THIS TOO. The composer becomes the unlock button the
 * moment the last step is current, which is while that step is still typing — so
 * a quick owner could click it and land the congratulations under a half-written
 * sentence. Everything revealed has to be on screen AND done talking.
 */
export function transcriptSettled(revealed, busy = {}, pastedThrough = 0) {
  if (visibleTranscriptIds(revealed, busy, pastedThrough).length !== revealed.length) return false;
  return !revealed.some((id) => busy[id] === true);
}

/** Is the tutorial holding this account back at all? */
export function isTutorialActive(progress) {
  return Boolean(progress?.started_at) && !progress?.completed_at;
}

/**
 * Must the chat surface hold, because a walkthrough is expected but cannot be
 * drawn yet?
 *
 * ⚠️ IT EXISTS TO REPLACE THREE SCREENS WITH ONE. Landing on /home out of /start
 * showed the ordinary composer and its suggested prompts (nothing had answered
 * yet), then an empty thread (the tutorial conversation was being created and
 * navigated to), then the walkthrough. `answered` covers the first gap and
 * `conversationId` the second.
 *
 * ⚠️ EVERY TRUE HERE MUST BE ENDED BY SOMETHING THAT ALWAYS ARRIVES. `answered`
 * is set by any settled fetch including a failed one, and the `conversationId`
 * clause additionally requires `active` — so a finished account, a network blip
 * and an impersonated visit all fall through to the ordinary product instead of
 * waiting forever on a loading card.
 *
 * ⚠️ AND IT IS FALSE ON THE FIRST RENDER FOR EVERYONE ELSE. `hinted` is a local
 * note left by a browser that was last seen mid-tutorial (see tutorialHint), so
 * an account that has never been in one never pays a frame for this — which is
 * the constraint the platform layout records when it explains why the old
 * blanket "wait for the fetch" was removed.
 *
 * @param {boolean} hinted this browser expects a tutorial.
 * @param {boolean} active the server says one is running.
 * @param {boolean} answered the tutorial fetch has settled, either way.
 * @param {string|null} conversationId the thread the walkthrough lives in.
 */
/**
 * The order a step block reveals itself in: prose, then any list, then the prose
 * that closes it, then the card.
 *
 * ⚠️ IT IS A PURE FUNCTION SO EVERY SCRIPT STEP CAN BE PROVED TO REACH "done".
 * The chain is driven by each part reporting that it finished, so a step shape
 * nobody thought about does not error — it simply stops revealing, and the
 * sentence telling the owner what to do never arrives. That is invisible until
 * somebody walks that exact step.
 *
 * @param {"lines"|"bullets"|"tail"} from the stage that just finished.
 * @param {boolean} hasList bullets, a ranked list, or campaign names.
 * @param {boolean} hasTail an `after` paragraph or a `cta`.
 */
export function nextRevealStage(from, { hasList, hasTail }) {
  if (from === "lines" && hasList) return "bullets";
  if (from !== "tail" && hasTail) return "tail";
  return "done";
}

export function isTutorialSettling({ hinted, active, answered, conversationId }) {
  if (!hinted && !active) return false;
  return !answered || (active && !conversationId);
}
