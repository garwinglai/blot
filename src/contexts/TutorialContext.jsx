"use client";

import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import useSWR from "swr";
import { readVisitFromDocument } from "@/lib/admin/impersonation";
import { isPageAuditFresh } from "@/lib/tutorial/jobStatus";
import { followChat } from "@/lib/tutorial/followChat";
import { readTutorialHint, writeTutorialHint } from "@/lib/tutorial/tutorialHint";
import {
  currentStepId,
  highlightFeatures,
  isTutorialActive,
  isTutorialSettling,
  revealedStepIds,
  unlockedFeatures,
} from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { FINALE_CHOICE_ID, taskForSignal } from "@/lib/tutorial/choiceMessage";

const TutorialContext = createContext(null);

/** How long the chat may be held waiting for the walkthrough. See `holdExpired`. */
const HOLD_CEILING_MS = 8000;

/**
 * How long the suggestion dock takes to fly up to the composer on the first pick
 * (a shared layoutId, 0.45s — see TutorialTasksDock). Blot's answer waits it out
 * so two things are not moving at once, and the thinking row covers the gap.
 */
const HANDOFF_MS = 520;

const fetchTutorial = async () => {
  const res = await fetch("/api/tutorial");
  if (!res.ok) return { active: false, progress: null, signals: {}, tasks: {} };
  return res.json();
};

/**
 * The welcome tutorial: what has been done, what that unlocks, and what should
 * be blinking.
 *
 * ⚠️ IT SITS ABOVE WorkspaceProvider, NOT INSIDE IT, AND THE ORDER IS
 * LOAD-BEARING. `applyPanel` is the single funnel every panel open passes
 * through — the rail, a chat card, a deep link, browser Back — so gating there
 * is what makes the lock airtight instead of a decoration on six rail rows. That
 * means the workspace has to be able to ASK this, which means this has to exist
 * first.
 *
 * ⚠️ IT FAILS OPEN, EVERYWHERE. A failed fetch, an account with no enrolment, an
 * admin looking at someone else's workspace: every one of those resolves to "no
 * gate". The cost of being wrong in that direction is a tutorial someone did not
 * get. The cost of being wrong the other way is a paying customer locked out of
 * their own account by a network blip, which is not a trade worth making even
 * once.
 */
export function TutorialProvider({ children }) {
  /**
   * ⚠️ AN ADMIN INSIDE SOMEONE ELSE'S ACCOUNT NEVER GETS THE GATE. Their visit is
   * read-only (guardVisit refuses every non-GET), so every write this makes would
   * be refused and the tutorial would sit on step one forever with the whole
   * workspace locked — which is precisely the account they were sent in to look
   * at. Read after mount: the cookie is not on the server render.
   */
  const [impersonating, setImpersonating] = useState(false);
  useEffect(() => { setImpersonating(Boolean(readVisitFromDocument()?.email)); }, []);

  const { data, mutate, isLoading } = useSWR("tutorial", fetchTutorial, {
    revalidateOnFocus: true,
    dedupingInterval: 5000,
    /**
     * Two things happen where this tree cannot hear them, so those are the two
     * things worth polling for.
     *
     *   1. Meta connects in a popup and a panel, not in this component.
     *   2. The product scan and the page read are server work that outlives the
     *      request that started it, so a reload mid-flight has nothing left
     *      holding the promise. The rows still land, and this is what notices.
     *
     * Nothing else polls: the rest of the steps are clicks in this tree, which
     * write and revalidate on their own. Function form so SWR re-evaluates
     * against fresh data instead of the closure captured on first render.
     */
    refreshInterval: (latest) => {
      if (!latest?.active) return 0;
      const s = latest.signals || {};
      const done = latest.progress?.done || {};
      const step = currentStepId(latest.progress, s);
      if (step === "meta") return 4000;
      /**
       * ⚠️ AND THE PRODUCTS STEP, FOR THE SAME REASON: it is finished somewhere
       * this tree cannot hear. The owner sets margin and type inside the Products
       * panel, which writes the row directly — there is no click here to hang a
       * revalidate off, so without this the step would sit open while the
       * evidence for closing it was already in the database.
       *
       * ⚠️ "products", NOT "product_details". That was a step of its own and the
       * products step absorbed it, so this named an id `currentStepId` can no
       * longer return and the poll it asks for never ran. The clause below only
       * covers the half of the step that is waiting on the scrape, so an owner
       * who added a product by hand — the whole empty-scrape path — filled in
       * margin and type and watched the row sit unticked until they reloaded.
       */
      if (step === "products") return 4000;
      /**
       * ⚠️ FRESHNESS, NOT EXISTENCE, FOR THE PAGE READ — THE SAME RULE THE ROW
       * ABOVE THE COMPOSER USES, AND IT HAS TO BE THE SAME OR THE POLL SWITCHES
       * ITSELF OFF WHILE THE JOB IT IS WATCHING IS STILL RUNNING. `hasFullAudit`
       * is true the moment the account has ANY audit, so on a replay this asked
       * "is there an audit" (yes, from this morning), concluded nothing was
       * outstanding, and stopped polling — leaving the one job that genuinely
       * takes a minute with nothing left to notice it finishing.
       */
      const jobOutstanding =
        (done.site_scan && !s.hasProducts) ||
        (done.page_scan && !isPageAuditFresh(done.page_scan, s));
      return jobOutstanding ? 8000 : 0;
    },
  });

  const progress = data?.progress || null;
  const signals = useMemo(() => data?.signals || {}, [data?.signals]);
  const tasks = useMemo(() => data?.tasks || {}, [data?.tasks]);
  /**
   * ⚠️ ONE SIGNALS OBJECT, DERIVED ONCE, OR THE LAST STEP NEVER FINISHES. The
   * `choose` step is answered by a task being picked rather than by a `done` key,
   * and `currentStepId` is computed here from `signals` — so augmenting only the
   * copy handed to consumers would leave the walkthrough's own sense of where the
   * owner is blind to the one thing that ends it.
   *
   * ⚠️ AND IT RIDES IN SIGNALS RATHER THAN BEING A SECOND WRITE. Picking already
   * writes to `tasks`, which is the store the to-do list above the composer
   * reads. Recording a `done` key for the same click would be a duplicate that
   * could disagree with it.
   */
  /**
   * ⚠️ ALL THREE TRIED, WHICH IS A LATER MOMENT THAN THE GATE COMING OFF. It is
   * what the ending in the transcript waits for and what makes the New chat row
   * glow, because the last thing the walkthrough asks for is a fresh thread.
   * Exposed here so the rail and the transcript agree without either counting
   * tasks itself.
   */
  const allTasksTried = useMemo(
    () => TUTORIAL_TASKS.every((t) => Boolean(tasks[t.signal])),
    [tasks],
  );
  const stepSignals = useMemo(
    () => ({ ...signals, anyTaskChosen: Object.values(tasks).some(Boolean) }),
    [signals, tasks],
  );

  const active = Boolean(data?.active) && isTutorialActive(progress) && !impersonating;

  /**
   * What this browser expects, before the fetch has said anything.
   *
   * ⚠️ useLayoutEffect, SO THE CORRECTION LANDS BEFORE THE BROWSER PAINTS. Reading
   * localStorage during render would desync hydration (the server has no such
   * value), and a plain useEffect runs AFTER paint — which would still flash one
   * frame of the ordinary home screen, the exact thing this exists to stop.
   *
   * ⚠️ IT IS NOT ALLOWED TO OUTLIVE THE FETCH. `settling` below folds it into a
   * condition that a real answer always ends, so a stale hint costs one loading
   * card and never a locked-out account. Nothing else in the app reads it.
   */
  const [hinted, setHinted] = useState(false);
  useLayoutEffect(() => { setHinted(readTutorialHint()); }, []);

  /**
   * ⚠️ ONLY A REAL ANSWER MOVES THE HINT. On a network failure SWR leaves `data`
   * undefined and `active` false (the provider fails open, by design) — writing
   * that down would teach the browser "no tutorial" from a blip, and the owner
   * would pay the flash on every load afterwards.
   */
  useEffect(() => {
    if (!data) return;
    writeTutorialHint(active);
    setHinted(active);
  }, [data, active]);

  /**
   * The chat surface must not commit to the ordinary product yet.
   *
   * ⚠️ IT COVERS THE WHOLE GAP, NOT JUST THE FETCH. Landing on /home straight out
   * of /start used to show three screens in a row: the normal composer with its
   * suggested prompts (nobody has answered yet), then an empty thread (the
   * tutorial conversation is being created and navigated to), then the
   * walkthrough. Two of those three were never meant to be seen, and both are
   * covered here — `!data` is the fetch, `!conversationId` is the round trip that
   * mints the thread.
   *
   * ⚠️ FALSE FOR EVERYONE ELSE, WHICH IS THE POINT. Without a hint and without an
   * active tutorial this is false on the very first render, so the platform still
   * paints without waiting — see the note in (platform)/layout.jsx about why the
   * old blanket `if (loading) return null` was removed.
   */
  const wantsHold = isTutorialSettling({
    hinted,
    active,
    answered: Boolean(data),
    conversationId: progress?.conversation_id || null,
  });

  /**
   * ⚠️ A CEILING, BECAUSE A LOADING SCREEN WITH NO EXIT IS WORSE THAN THE FLASH IT
   * REPLACED. Every clause in `wantsHold` is meant to be ended by something that
   * always arrives, but one of them depends on a WRITE rather than a read: the
   * tutorial conversation has to be created before it has an id. If that keeps
   * failing (offline, a refused insert), useTutorialConversation retries forever
   * and the owner watches a spinner with no way past it. After this the product
   * comes back and they can at least use it.
   *
   * Deliberately longer than any wait this is designed to cover — a fetch and one
   * insert — so it only ever fires on a genuine fault, never on a slow network.
   */
  const [holdExpired, setHoldExpired] = useState(false);
  useEffect(() => {
    if (!wantsHold) { setHoldExpired(false); return undefined; }
    const id = setTimeout(() => setHoldExpired(true), HOLD_CEILING_MS);
    return () => clearTimeout(id);
  }, [wantsHold]);

  const settling = wantsHold && !holdExpired;

  const stepId = active ? currentStepId(progress, stepSignals) : null;
  const unlocked = active ? unlockedFeatures(progress, stepSignals) : null;
  /**
   * ⚠️ MEMOISED ON ITS CONTENTS, NOT REBUILT PER RENDER. This is a Set now, and a
   * fresh Set every render is a fresh identity — it sits in the context value's
   * dependency list, so an unmemoised one would rebuild that value on every
   * render and re-render every consumer of the tutorial context, forever. The
   * joined ids are the actual dependency.
   */
  const highlightKey = active ? [...highlightFeatures(progress, stepSignals)].sort().join(",") : "";
  const highlight = useMemo(
    () => new Set(highlightKey ? highlightKey.split(",") : []),
    [highlightKey],
  );
  const revealed = useMemo(
    () => (progress ? revealedStepIds(progress, stepSignals) : []),
    [progress, stepSignals],
  );

  /**
   * ⚠️ `null` MEANS NO GATE AND IS NOT THE SAME AS AN EMPTY SET. An empty set is
   * "the tutorial is running and nothing is open yet", which is a real state on
   * step one. Collapsing the two would leave a finished account unable to open
   * anything at all.
   */
  const isUnlocked = useCallback(
    (feature) => !unlocked || unlocked.has(feature),
    [unlocked],
  );

  /**
   * One writer for every kind of progress, so the optimistic update and the POST
   * body can never describe different things.
   *
   * ⚠️ OPTIMISTIC AND THEN REVALIDATED. The steps are clicks in a walkthrough:
   * making someone watch a round trip before the next line appears is what made
   * the /start survey feel broken, and the fix there was the same one. A failed
   * write is corrected by the revalidate, and the worst case is a step that
   * un-ticks and has to be done again.
   */
  /**
   * ⚠️ ONE POST AT A TIME, BECAUSE THE ROUTE IS A READ-MODIFY-WRITE ON ONE JSONB
   * COLUMN. `/api/tutorial` reads `getting_started`, merges into it and writes
   * the whole object back, so two overlapping POSTs each read the same before
   * state and the second write silently drops whatever the first added.
   *
   * Unlocking fires exactly that pair: markDone("unlock") posts, and the
   * completion effect below posts `complete` on the very next render. Whichever
   * landed last won the column, so about half the time `completed_at` was thrown
   * away by the write that carried `done.unlock` — the tutorial was finished on
   * screen, unfinished in the database, and the celebration never rendered
   * because it hangs off `completed`. That is the "sometimes no confetti" bug.
   *
   * ⚠️ AND ONLY THE LAST WRITE OF A BURST REVALIDATES. Revalidating between the
   * two would pull server state that is deliberately half-applied and flip the
   * ending back off for a beat.
   */
  const queueRef = useRef(Promise.resolve());
  const pendingRef = useRef(0);
  const write = useCallback(
    (body, optimistic) => {
      if (!active && !body.task) return queueRef.current;
      if (optimistic) mutate(optimistic, { revalidate: false });
      pendingRef.current += 1;
      // The chain must never reject, or one failed write stalls every write
      // after it for the rest of the session.
      queueRef.current = queueRef.current.then(async () => {
        try {
          await fetch("/api/tutorial", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
        } catch {
          // The revalidate is the correction. See the note on optimism above.
        } finally {
          pendingRef.current -= 1;
          if (pendingRef.current === 0) await mutate();
        }
      });
      return queueRef.current;
    },
    [active, mutate],
  );

  const markDone = useCallback(
    (key) => {
      if (!active || !key || progress?.done?.[key]) return;
      // ⚠️ A TIMESTAMP OPTIMISTICALLY TOO, MATCHING WHAT THE ROUTE WILL WRITE.
      // Optimistically writing `true` here and a time on the server made the
      // landing page row flip done → running → done across the revalidate, for
      // the one job whose whole point is that it takes a minute.
      const at = new Date().toISOString();
      write({ done: key }, {
        ...data,
        progress: { ...progress, done: { ...(progress?.done || {}), [key]: at } },
      });
    },
    [active, data, progress, write],
  );

  const skipStep = useCallback(
    (id) => {
      if (!active || !id) return;
      write({ skip: id }, {
        ...data,
        progress: { ...progress, skipped: { ...(progress?.skipped || {}), [id]: true } },
      });
    },
    [active, data, progress, write],
  );

  const linkConversation = useCallback(
    (id) => {
      if (!active || !id || progress?.conversation_id === id) return;
      write({ conversation_id: id }, {
        ...data,
        progress: { ...progress, conversation_id: id },
      });
    },
    [active, data, progress, write],
  );

  /**
   * Which answers this session put in the thread.
   *
   * ⚠️ IT IS WHAT DECIDES WHETHER AN ANSWER TYPES. A walkthrough answer is a real
   * message row now, so on a reload it arrives through the history like any other
   * message and must paste; picked just now, under the button that was pressed, it
   * has to write itself out. The id of the row we created is the only honest test
   * — a timestamp comparison would be guessing against the server's clock.
   */
  const [freshChoiceIds, setFreshChoiceIds] = useState(() => new Set());

  /**
   * Is Blot about to say something in the thread?
   *
   * ⚠️ A COUNT, NOT A BOOLEAN, because two of these can overlap — pressing a
   * second suggestion while the first is still writing, or Complete straight
   * after one. With a flag the first to finish would clear the indicator out
   * from under the second.
   */
  const [saying, setSaying] = useState(0);

  /**
   * Has the owner asked for the closing word?
   *
   * ⚠️ THE ENDING IS PRESSED FOR, NOT PUSHED. Finishing the third task used to
   * drop the congratulations into the transcript by itself, on top of whatever the
   * owner was reading, and take the dock with it. Now the dock stays put with all
   * three ticked and offers a button; this is what that button sets. Owner's call
   * 2026-09-10.
   */
  const [finaleShown, setFinaleShown] = useState(false);

  /**
   * Put one of Blot's walkthrough lines in the thread, as a real message.
   *
   * ⚠️ IT IS A MESSAGE SO IT LANDS AT THE BOTTOM. Everything the walkthrough says
   * used to render inside the derived transcript, which draws ABOVE every message
   * — so after a real conversation both the answers and the ending were written
   * out of sight at the top of the thread. Owner's report 2026-09-10, twice.
   *
   * ⚠️ BEST EFFORT, ALWAYS. Whatever triggered it — a tick, a button — has
   * already been recorded by the caller, so a failed write costs the line in the
   * thread and nothing else. It must never take the click with it.
   */
  const sayInThread = useCallback(async (taskId) => {
    /**
     * ⚠️ THE INDICATOR GOES UP ON THE CLICK, BEFORE ANYTHING IS AWAITED. Between
     * the press and the row landing there is a round trip and the dock's own
     * flight, and for that second the chat showed nothing at all — so the press
     * read as having missed. Blot is about to speak, so the chat says Blot is
     * about to speak, using the same thinking row every real turn uses.
     */
    setSaying((n) => n + 1);
    /**
     * ⚠️ THE CHAT HAS TO BE LOOKING AT THE BOTTOM BEFORE ANY OF THIS LANDS.
     * The dock sits above the composer, and pressing a row while scrolled up
     * wrote the indicator and then the answer off the bottom of the viewport —
     * so the press read as having done nothing at all. Owner's report
     * 2026-09-10. This fires at the CLICK, before the round trip, because the
     * indicator is already growing the transcript by then; the panel's
     * follow-mode only scrolls for height changes it is armed for.
     */
    followChat();
    try {
      /**
       * ⚠️ THE DOCK'S FLIGHT RUNS ALONGSIDE THE WRITE, NOT AFTER IT. Picking the
       * first choice ends the walkthrough, which sends the task list travelling up
       * to the composer (a shared layoutId, 0.45s — see TutorialTasksDock), and an
       * answer landing mid-flight means two things moving at once. Both clocks
       * start at the click, so the wait is whichever is slower rather than the sum.
       */
      const [res] = await Promise.all([
        fetch("/api/tutorial/choice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: taskId }),
        }),
        new Promise((r) => setTimeout(r, HANDOFF_MS)),
      ]);
      const body = await res.json().catch(() => ({}));
      // Only a row THIS session created types; see freshChoiceIds.
      if (body?.messageId) setFreshChoiceIds((prev) => new Set([...prev, body.messageId]));
      /**
       * ⚠️ THE PANEL OWNS THE MESSAGE LIST, NOT THIS CONTEXT. SWR is keyed on the
       * conversation several trees away, so an event is how the new row gets on
       * screen without threading a refetch through the dock, the card and the
       * transcript. Same shape as `blot:products-saved`.
       */
      window.dispatchEvent(new CustomEvent("blot:tutorial-choice"));
    } catch {
      // Nothing the owner can act on, and the click is already recorded.
    } finally {
      // ⚠️ `finally`, SO A FAILED WRITE STILL TAKES THE INDICATOR DOWN. A spinner
      // that outlives the thing it was waiting for is worse than no spinner.
      setSaying((n) => Math.max(0, n - 1));
    }
  }, []);

  /**
   * The three activation items. Written even with no tutorial on the account.
   *
   * ⚠️ PICKING ALSO PUTS BLOT'S ANSWER IN THE THREAD. The tick is what the
   * checklist and the gate read, so it is written first and independently.
   */
  const markTask = useCallback(
    (signal) => {
      if (!signal || tasks[signal]) return;
      write({ task: signal }, { ...data, tasks: { ...tasks, [signal]: true } });
      const task = taskForSignal(signal);
      if (task) sayInThread(task.id);
    },
    [data, tasks, write, sayInThread],
  );

  /**
   * The owner asked for the closing word.
   *
   * ⚠️ IT WRITES THE ENDING INTO THE THREAD RATHER THAN INTO THE TRANSCRIPT. That
   * is the whole bug: pressing "Complete" after a conversation rendered the
   * congratulations at the TOP of the thread, above everything, so the button
   * looked like it did nothing. The flag still flips — the dock reads it to leave
   * and the rail reads it to glow — but the words are a row now.
   */
  const showFinale = useCallback(() => {
    setFinaleShown(true);
    sayInThread(FINALE_CHOICE_ID);
  }, [sayInThread]);

  /**
   * The moment the gate comes off.
   *
   * ⚠️ FIRED FROM AN EFFECT RATHER THAN FROM THE LAST CLICK, because the last
   * step is the one nobody clicks. Meta connects in a popup and lands here as a
   * poll result, so "every step is behind them" is a state to notice, not an
   * event to handle. The ref is what stops the effect firing again on the render
   * the write causes.
   */
  const completingRef = useRef(false);
  useEffect(() => {
    if (!active || stepId !== null || completingRef.current) return;
    completingRef.current = true;
    write({ complete: true }, {
      ...data,
      active: false,
      progress: { ...progress, completed_at: new Date().toISOString() },
    });
  }, [active, stepId, data, progress, write]);

  /**
   * A product was just saved and we are re-reading to see whether that finished
   * the step.
   *
   * ⚠️ IT EXISTS TO BE SHOWN, NOT ONLY TO BE FAST. The product-details step is
   * settled by evidence in the database, so the owner types a margin into a panel
   * and the row in the chat does not move — it used to sit unticked for up to
   * four seconds (800ms of autosave debounce, the PATCH, then the next poll) with
   * nothing on screen admitting a check was even running. Refetching at once fixes
   * the delay; saying so fixes the silence, which was the worse half.
   *
   * ⚠️ NOT SWR's `isValidating`. That is also true on every routine poll, so a row
   * driven by it would blink "checking" every four seconds at somebody who had
   * touched nothing.
   */
  const [recheckingProducts, setRecheckingProducts] = useState(false);
  useEffect(() => {
    const onSaved = async () => {
      setRecheckingProducts(true);
      try { await mutate(); } finally { setRecheckingProducts(false); }
    };
    window.addEventListener("blot:products-saved", onSaved);
    return () => window.removeEventListener("blot:products-saved", onSaved);
  }, [mutate]);

  /**
   * Which background read failed, this session.
   *
   * ⚠️ IT LIVES HERE BECAUSE TWO SURFACES ASK AND THEY MUST NOT DISAGREE. The
   * step card in the transcript owns the retry and the skip; the jobs card above
   * the composer owns the progress row. Both read it through useTutorialJobs,
   * and when that hook held the state itself each mount got its OWN copy — the
   * card would say "that did not work" while the row beside the composer span
   * forever, because the failure was recorded in a different instance.
   *
   * ⚠️ SESSION STATE, NOT STORED. A failure is about this attempt. Persisting it
   * would mean a page reload showed a stale error over a job that had since been
   * retried and worked.
   */
  const [jobFailures, setJobFailures] = useState({});
  const noteJobFailure = useCallback((job, reason) => {
    setJobFailures((f) => (f[job] === reason ? f : { ...f, [job]: reason }));
  }, []);

  /**
   * Is one of Meta's own connect dialogs on screen right now?
   *
   * ⚠️ THE WALKTHROUGH HAS TO WAIT FOR IT, AND HAD NO WAY OF KNOWING. `metaConnected`
   * flips as soon as a spendable ad account lands, which is several clicks before
   * the owner is done — the pixel picker and its Done screen are still in front of
   * them. So the step after Meta typed itself out, buttons and all, behind a dimmed
   * backdrop. See heldForMetaModal.
   *
   * ⚠️ A COUNT, NOT A BOOLEAN. Two dialogs hand over within the same flow (ad
   * account, then pixel), and with a plain flag the first one unmounting would
   * report "closed" while the second was opening.
   *
   * ⚠️ SESSION STATE AND DELIBERATELY NOT PERSISTED. It answers "is a dialog open",
   * never "was one dismissed" — so a reload mid-flow releases the walkthrough
   * rather than stranding it behind a dialog that is no longer there.
   */
  const [metaModals, setMetaModals] = useState(0);
  const reportMetaModal = useCallback((open) => {
    setMetaModals((n) => Math.max(0, n + (open ? 1 : -1)));
  }, []);

  /**
   * Did the gate come off during THIS session? The celebration is a one-off, and
   * it must not replay every time someone reopens the tutorial chat a week later.
   */
  const [justUnlocked, setJustUnlocked] = useState(false);
  const wasActiveRef = useRef(false);
  useEffect(() => {
    if (active) wasActiveRef.current = true;
    else if (wasActiveRef.current) {
      wasActiveRef.current = false;
      setJustUnlocked(true);
    }
  }, [active]);

  const value = useMemo(
    () => ({
      active,
      isLoading,
      settling,
      stepId,
      revealed,
      highlight,
      isUnlocked,
      progress,
      /**
       * The same object the step logic above is derived from. See stepSignals. */
      signals: stepSignals,
      tasks,
      allTasksTried,
      conversationId: progress?.conversation_id || null,
      // Whether the tutorial has ever run on this account, finished or not. The
      // chat surface needs it to know the "Welcome tutorial" thread is special
      // long after the gate is gone.
      enrolled: Boolean(progress?.started_at),
      completed: Boolean(progress?.completed_at),
      justUnlocked,
      clearJustUnlocked: () => setJustUnlocked(false),
      jobFailures,
      noteJobFailure,
      recheckingProducts,
      // Meta's own connect dialogs, and the closing word they gate. See above.
      metaModalOpen: metaModals > 0,
      reportMetaModal,
      finaleShown,
      showFinale,
      // Which answers THIS session wrote, so only those type. See markTask.
      freshChoiceIds,
      // Blot is about to speak in the thread. See sayInThread.
      saying: saying > 0,
      markDone,
      skipStep,
      linkConversation,
      markTask,
      refresh: mutate,
    }),
    [
      active, isLoading, settling, stepId, revealed, highlight, isUnlocked, progress, stepSignals,
      tasks, allTasksTried, justUnlocked, jobFailures, noteJobFailure, recheckingProducts, markDone, skipStep,
      metaModals, reportMetaModal, finaleShown, showFinale, freshChoiceIds, saying,
      linkConversation, markTask, mutate,
    ],
  );

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}

/**
 * ⚠️ THE FALLBACK IS "NO GATE", for a component rendered outside the provider.
 * Same reasoning as useWorkspace's: a missing provider should degrade to the
 * unrestricted product, never to a locked one.
 */
const OPEN = {
  active: false,
  isLoading: false,
  settling: false,
  stepId: null,
  revealed: [],
  highlight: null,
  isUnlocked: () => true,
  progress: null,
  signals: {},
  tasks: {},
  allTasksTried: false,
  conversationId: null,
  enrolled: false,
  completed: false,
  justUnlocked: false,
  clearJustUnlocked: () => {},
  jobFailures: {},
  noteJobFailure: () => {},
  recheckingProducts: false,
  metaModalOpen: false,
  reportMetaModal: () => {},
  finaleShown: false,
  showFinale: () => {},
  freshChoiceIds: new Set(),
  saying: false,
  markDone: () => {},
  skipStep: () => {},
  linkConversation: () => {},
  markTask: () => {},
  refresh: () => {},
};

export function useTutorial() {
  return useContext(TutorialContext) || OPEN;
}
