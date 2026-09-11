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

import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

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
  /**
   * ⚠️ THE FIRST STEP OPENS THE RAIL, BECAUSE THERE IS NO LONGER A STEP THAT
   * TEACHES IT. `rail_hover` was "hover the menu on the left" and it was removed
   * as a waste of the owner's time (owner's call 2026-09-10): it taught a gesture
   * people already know, in the one flow where they are deciding whether this
   * thing respects their time. FEATURE.RAIL has to be unlocked by SOMETHING or
   * AppRail never expands and every later step's "click it in the left menu"
   * points at a bar that will not open.
   *
   * ⚠️ THE ROWS ARE STILL LOCKED INDIVIDUALLY. Opening the rail is not opening
   * the panels: each row checks its own feature, so the menu expands from the
   * first message while Brand, Products and the rest light up in turn.
   */
  { id: "site_scan", unlocks: [FEATURE.RAIL], skippable: true },
  /**
   * ⚠️ BOTH LANDING STEPS GO TOGETHER WITH THE RAIL ROW, AND THAT IS NOT
   * OPTIONAL. `landing` is "click Landing page in the menu", which is
   * uncompletable once that row is gone — and this walkthrough LOCKS the product
   * until every step is done, so leaving it in would strand every new account
   * behind an instruction it cannot follow. `page_scan` starts the read that
   * `landing` exists to show, so it has nothing to hand over on its own.
   */
  ...(LANDING_PAGE_ENABLED ? [{ id: "page_scan", unlocks: [], skippable: true }] : []),
  /**
   * ⚠️ BRAND COMES BEFORE PRODUCTS AND THAT IS THE WHOLE POINT OF THE ORDER. The
   * product scrape starts on the first step and takes about a minute, so this is
   * the step that fills the wait: "while I grab your products, let's check your
   * brand". Putting Products first would have parked the owner in front of a
   * spinner on the second thing they ever saw.
   */
  { id: "brand", unlocks: [FEATURE.BRANDKIT] },
  /**
   * ⚠️ IT WAITS FOR THE SCRAPE ON PURPOSE, AND IT ABSORBED `product_details`.
   * Price, AOV, margin and type are asked for here rather than in a second block
   * that sent the owner back into the panel they had just been debriefed about.
   * See isStepWorkDone: it still finishes on the FIELDS, never on the panel
   * opening, which is the one thing worth keeping from the old split.
   */
  { id: "products", unlocks: [FEATURE.PRODUCTS] },
  // See the note on page_scan above — these two are one feature.
  ...(LANDING_PAGE_ENABLED ? [{ id: "landing", unlocks: [FEATURE.LANDING] }] : []),
  { id: "meta", unlocks: [FEATURE.INTEGRATIONS], skippable: true },
  /**
   * ⚠️ THE LAST STEP IS A CHOICE, AND IT REPLACED THREE. `campaigns` walked the
   * owner through the Campaigns panel, `creatives` through three Creatives tabs,
   * and `unlock` sat at the end telling them to click the composer. All of it was
   * touring rooms. The owner came here to make an ad, draft a campaign or read a
   * campaign they are running, so the walkthrough now asks which and gets out of
   * the way. Owner's call 2026-09-10.
   *
   * ⚠️ IT UNLOCKS NOTHING, BECAUSE CHOOSING IS WHAT UNLOCKS. Picking any of the
   * three finishes the step, which ends the walkthrough, which opens the chat and
   * fires the confetti. The other two stay as a to-do list above the composer.
   */
  { id: "choose", unlocks: [] },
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

/**
 * The steps that hold before handing over, and what their button says.
 *
 * ⚠️ A PAUSE, NOT A STEP, AND THE DIFFERENCE IS THE WHOLE FEATURE. Opening Brand
 * used to reveal the Creatives block in the same commit as the Brand debrief, so
 * an owner who wanted to actually READ their brand kit was doing it under a
 * paragraph introducing the next panel. These two steps now finish their say and
 * then wait to be released.
 *
 * ⚠️ IT IS NOT IN TUTORIAL_STEPS AND MUST NOT BE. It takes no dot in the progress
 * row, adds nothing to the count, and unlocks nothing — owner's explicit call.
 * The key is `<id>_continue` so DONE_KEYS picks it up and the route will accept
 * the write, but nothing else in the walkthrough knows it exists.
 *
 * ⚠️ THE LABEL NAMES WHERE THEY ARE GOING, NOT "Next". A button that says Next
 * beside a panel they are still reading is asking them to leave something for
 * nothing. Naming the destination is what makes it a choice.
 */
export const STEP_CONTINUE = {
  // ⚠️ "Next", NOT THE DESTINATION, ON THIS ONE. Every other pause names where it
  // goes, on the reasoning that a bare Next asks somebody to give up what they
  // are reading for nothing. The owner asked for Next here specifically, and the
  // line above the button already says what happens: review your brand now or
  // come back to it later.
  brand: "Next",
};

/** The done-key a step's continue button writes, or null when it has none. */
export function continueKeyFor(stepId) {
  return STEP_CONTINUE[stepId] ? `${stepId}_continue` : null;
}

/**
 * Every key a client is allowed to mark done, so the route can allowlist writes.
 *
 * ⚠️ THE CONTINUE KEYS HAVE TO BE IN HERE OR THE BUTTON IS A DEAD END. The route
 * refuses any key not on this list, so a pause whose release cannot be written is
 * a walkthrough that stops permanently at Brand. The keys are appended rather
 * than folded into the map above because a continue is not a step and must not
 * start behaving like one anywhere else.
 */
export const DONE_KEYS = [
  ...TUTORIAL_STEPS.flatMap((s) => (s.parts ? s.parts.map((p) => `${s.id}_${p}`) : [s.id])),
  ...Object.keys(STEP_CONTINUE).map((id) => `${id}_continue`),
];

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
/**
 * Has the owner done the WORK of this step, ignoring any continue gate?
 *
 * ⚠️ THE SPLIT EXISTS SO THE DEBRIEF CAN ARRIVE BEFORE THE BUTTON. The transcript
 * shows a step's closing prose once it is finished, and gating that on the
 * continue click would hide the very text the pause was added to give people time
 * to read. Work done reveals the debrief and the button; the button reveals the
 * next step.
 */
export function isStepWorkDone(step, progress, signals = {}) {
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
  /**
   * ⚠️ OPENING THE PANEL IS NOT ENOUGH, AND NEITHER IS FINDING PRODUCTS IN IT.
   * This step absorbed the old `product_details` step, so it now carries both
   * halves of that job: the owner has to have opened Products, the scrape has to
   * have put something in it, and a product has to actually carry a margin and a
   * type. The last of those is why the old split existed at all, and it is the
   * part worth keeping — a step that ticks on the panel opening would walk
   * someone into a campaign with no price to bid against.
   *
   * ⚠️ `hasProducts` IS SEPARATE FROM `hasProductDetails` AND BOTH ARE NEEDED.
   * When the scrape finds nothing the step's job changes to "add one by hand",
   * and details on zero products is vacuously true.
   */
  if (step.id === "products") {
    return Boolean(done.products)
      && Boolean(signals.hasProducts)
      && Boolean(signals.hasProductDetails);
  }
  /**
   * ⚠️ ANSWERED BY THE PICK, NOT BY A done KEY. Choosing writes to `tasks`, which
   * is the same store the to-do list above the composer reads, so a second write
   * recording the click would be a duplicate that could disagree with it. The
   * context puts the answer in `signals` for exactly this.
   */
  if (step.id === "choose") return Boolean(signals.anyTaskChosen);
  if (step.parts) return step.parts.every((p) => Boolean(done[`${step.id}_${p}`]));
  return Boolean(done[step.id]);
}

/**
 * Is this step finished AND released?
 *
 * ⚠️ EVERYTHING THAT DECIDES WHERE THE OWNER IS USES THIS, NOT THE WORK CHECK.
 * `currentStepId` and `unlockedFeatures` both run through here, which is what
 * makes the continue button actually hold the walkthrough rather than merely
 * drawing a button next to a step that has already moved on.
 */
export function isStepDone(step, progress, signals = {}) {
  if (!isStepWorkDone(step, progress, signals)) return false;
  const key = continueKeyFor(step.id);
  if (!key) return true;
  const { done, skipped } = normalize(progress);
  // A skipped step is behind them however it got there, so it is never held.
  return Boolean(skipped[step.id]) || Boolean(done[key]);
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
 * How many step dots are filled, given the step the owner is on.
 *
 * ⚠️ EXTRACTED SO IT CAN BE TESTED, because the two states that matter are the
 * two nobody clicks through by hand. There is no React testing library in this
 * repo, so the alternative to a pure function here is a component whose edge
 * cases are only ever exercised in production.
 *
 * ⚠️ A NULL `current` MEANS EVERY STEP IS BEHIND THEM, NOT NONE. That is the real
 * state between the last step ticking and the gate coming off, and treating it as
 * zero would empty the whole row at the one moment it should read as complete.
 *
 * ⚠️ AND IT COUNTS POSITION, NOT COMPLETIONS. A SKIPPED step has no `done` entry
 * but is genuinely behind the owner, so counting `progress.done` would leave a
 * permanent hole in the row for a step they can never go back and fill.
 *
 * @param {string|null} current the step id in hand, or null when all are done.
 * @param {string[]} ids the step list, defaulting to the live one.
 * @returns {number} how many dots are full. Never negative, never over the total.
 */
export function filledStepCount(current, ids = TUTORIAL_STEP_IDS) {
  if (current === null || current === undefined) return ids.length;
  const at = ids.indexOf(current);
  // An id the list does not know places nobody, so nothing is claimed as done.
  return at < 0 ? 0 : at;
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
  /**
   * ⚠️ THE RAIL IS NEVER HIGHLIGHTED, BECAUSE IT IS NOT SOMEWHERE TO GO. The
   * first step unlocks it so the menu can open at all, and `unlocks` doubles as
   * the highlight set — so without this the opening step would be pointing the
   * owner at the nav bar while its card asks them to pull their products.
   * Nothing renders a ring for it either way; this keeps the SET honest.
   */
  return new Set((step?.unlocks || []).filter((f) => f !== FEATURE.RAIL));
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
 * Hold the transcript at Meta while Meta's own connect dialog is still open.
 *
 * ⚠️ THE STEP AFTER META USED TO TYPE ITSELF OUT BEHIND A MODAL. Connecting is a
 * popup, an ad account picker and then a pixel dialog ending in Done — and
 * `metaConnected` flips the moment the account lands, which is several clicks
 * before the owner is looking at the chat again. So "what do you want to try
 * first?" and its three buttons arrived, animated, and finished under a dimmed
 * backdrop, and the owner closed the dialog onto a question already asked.
 *
 * ⚠️ IT IS A PAUSE, NOT A DISMISSAL, AND IT MUST NOT PERSIST. The condition is
 * "a dialog is open right now", so closing it, reloading, or never opening one at
 * all all release immediately. Remembering that a dialog was dismissed would mean
 * an owner who reloads mid-flow never gets the rest of the walkthrough.
 *
 * @param {string[]} revealed Step ids, in order.
 * @param {boolean} metaModalOpen Is a Meta connect dialog on screen?
 * @returns {string[]} The prefix that may render.
 */
export function heldForMetaModal(revealed, metaModalOpen) {
  if (!metaModalOpen) return revealed;
  const at = revealed.indexOf("meta");
  return at === -1 ? revealed : revealed.slice(0, at + 1);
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

/** The order the stages are passed through. Only used to compare two of them. */
const REVEAL_ORDER = ["lines", "bullets", "tail", "done"];

/**
 * The stage a block moves to when one of its parts reports that it finished.
 *
 * ⚠️ IT ONLY EVER MOVES FORWARD, AND THAT IS THE WHOLE REASON THIS EXISTS. A step
 * whose copy is REWRITTEN mid-reveal grows parts it did not have a moment ago —
 * the products step spends the wait with no list, no closing line and no card,
 * and gains all three the instant the scrape answers. Those new parts mount
 * already-settled and report at once, so a bare `nextRevealStage` took a block
 * that had reached "done" and sent it BACK to "tail" on the late bullet report.
 * Nothing was left to report "tail" a second time, so the block stopped there and
 * the card never came back.
 *
 * ⚠️ THE SYMPTOM WAS AN UNFINISHABLE WALKTHROUGH, not a cosmetic one. That card
 * carries the only two rows on the products step, and the step cannot complete
 * without them — so every owner who reached the step before their scrape
 * answered, which the script says is most of them, was left reading an
 * instruction with nothing to click. Only a reload cleared it.
 *
 * @param {"lines"|"bullets"|"tail"|"done"} current where the block is now.
 * @param {"lines"|"bullets"|"tail"} from the stage that just finished.
 * @param {boolean} hasList bullets, a ranked list, or campaign names.
 * @param {boolean} hasTail an `after` paragraph or a `cta`.
 */
export function advanceRevealStage(current, from, { hasList, hasTail }) {
  const next = nextRevealStage(from, { hasList, hasTail });
  return REVEAL_ORDER.indexOf(next) > REVEAL_ORDER.indexOf(current) ? next : current;
}

export function isTutorialSettling({ hinted, active, answered, conversationId }) {
  if (!hinted && !active) return false;
  return !answered || (active && !conversationId);
}
