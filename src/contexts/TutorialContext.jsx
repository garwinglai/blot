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
 * ⚠️ It sits above WorkspaceProvider, not inside it. `applyPanel` is the single
 * funnel every panel open passes through (rail, chat card, deep link, browser
 * Back), and it gates by asking this context, so this has to exist first.
 *
 * ⚠️ It fails open everywhere. A failed fetch, an account with no enrolment, or
 * an admin in someone else's workspace all resolve to "no gate", so a network
 * blip never locks a paying customer out of their account.
 */
export function TutorialProvider({ children }) {
  /**
   * ⚠️ An admin inside someone else's account never gets the gate. The visit is
   * read-only (guardVisit refuses every non-GET), so every write here would fail
   * and the workspace would stay locked on step one. Read after mount, since the
   * cookie is not on the server render.
   */
  const [impersonating, setImpersonating] = useState(false);
  useEffect(() => { setImpersonating(Boolean(readVisitFromDocument()?.email)); }, []);

  const { data, mutate, isLoading } = useSWR("tutorial", fetchTutorial, {
    revalidateOnFocus: true,
    dedupingInterval: 5000,
    /**
     * Polls only for steps finished where this tree cannot hear them:
     *
     *   1. Meta connects in a popup and a panel, not in this component.
     *   2. The product scan and the page read are server work that outlives the
     *      request that started it, so a reload mid-flight has nothing left
     *      holding the promise. The rows still land, and this is what notices.
     *
     * The other steps are clicks in this tree, which write and revalidate on
     * their own. Function form so SWR re-evaluates against fresh data instead of
     * the closure captured on first render.
     */
    refreshInterval: (latest) => {
      if (!latest?.active) return 0;
      const s = latest.signals || {};
      const done = latest.progress?.done || {};
      const step = currentStepId(latest.progress, s);
      if (step === "meta") return 4000;
      /**
       * The products step is finished inside the Products panel, which writes
       * the row directly with no click here to revalidate off. This covers
       * products added by hand, which the scrape clause below does not.
       */
      if (step === "products") return 4000;
      /**
       * ⚠️ Freshness, not existence, for the page read, matching the row above
       * the composer. `hasFullAudit` is true for any older audit, which would
       * switch the poll off while a replayed read is still running.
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
   * ⚠️ One signals object, derived once. The `choose` step is answered by a
   * picked task rather than a `done` key, and `currentStepId` reads `signals`
   * here too, so augmenting only the consumers' copy would mean the last step
   * never finishes. It rides in signals because picking already writes `tasks`,
   * and a second `done` key could disagree with it.
   */
  /**
   * All three tasks tried, which is later than the gate coming off. The ending in
   * the transcript waits for it and the New chat row glows on it. Exposed here
   * so the rail and the transcript agree without counting tasks themselves.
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
   * ⚠️ useLayoutEffect so the correction lands before paint. Reading localStorage
   * during render would desync hydration, and useEffect runs after paint, which
   * flashes one frame of the ordinary home screen.
   *
   * ⚠️ The hint never outlives the fetch. `settling` below folds it into a
   * condition a real answer always ends, so a stale hint costs one loading card
   * and never a locked-out account.
   */
  const [hinted, setHinted] = useState(false);
  useLayoutEffect(() => { setHinted(readTutorialHint()); }, []);

  /**
   * ⚠️ Only a real answer moves the hint. On a network failure `data` is
   * undefined and `active` is false, and writing that down would teach the
   * browser "no tutorial" from a blip.
   */
  useEffect(() => {
    if (!data) return;
    writeTutorialHint(active);
    setHinted(active);
  }, [data, active]);

  /**
   * The chat surface must not commit to the ordinary product yet.
   *
   * Covers the whole gap from /start to the walkthrough: `!data` is the fetch and
   * `!conversationId` is the round trip that mints the tutorial thread.
   *
   * Without a hint and without an active tutorial this is false on the first
   * render, so the platform paints without waiting for everyone else.
   */
  const wantsHold = isTutorialSettling({
    hinted,
    active,
    answered: Boolean(data),
    conversationId: progress?.conversation_id || null,
  });

  /**
   * ⚠️ A ceiling, so the hold can always give up. One clause in `wantsHold` waits
   * on a write (creating the tutorial conversation), and if that keeps failing
   * useTutorialConversation retries forever. After this the product comes back.
   *
   * Longer than a fetch plus one insert, so it fires only on a genuine fault.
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
   * ⚠️ Memoised on its contents. A fresh Set each render is a fresh identity in
   * the context value's dependencies, which would re-render every consumer on
   * every render. The joined ids are the actual dependency.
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
   * ⚠️ `null` means no gate and is not the same as an empty set. An empty set is
   * "running, nothing open yet", a real state on step one. Collapsing the two
   * would leave a finished account unable to open anything.
   */
  const isUnlocked = useCallback(
    (feature) => !unlocked || unlocked.has(feature),
    [unlocked],
  );

  /**
   * One writer for every kind of progress, so the optimistic update and the POST
   * body can never describe different things.
   *
   * Optimistic, then revalidated. A failed write is corrected by the revalidate,
   * and the worst case is a step that un-ticks and has to be done again.
   *
   * ⚠️ One POST at a time. `/api/tutorial` reads `getting_started`, merges and
   * writes the whole JSONB column back, so overlapping POSTs drop each other's
   * changes. Unlocking fires exactly that pair (markDone("unlock"), then
   * `complete` on the next render), and losing `completed_at` skips the
   * celebration.
   *
   * ⚠️ Only the last write of a burst revalidates. Revalidating between them pulls
   * half-applied server state and flips the ending off for a beat.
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
      // ⚠️ A timestamp, matching what the route writes. Writing `true` here would
      // flip the landing page row done → running → done across the revalidate.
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
   * ⚠️ This decides whether an answer types. A row loaded from history on reload
   * must paste, and one written under the button just pressed must type. The id
   * of the row we created is the only honest test, since a timestamp comparison
   * would guess against the server's clock.
   */
  const [freshChoiceIds, setFreshChoiceIds] = useState(() => new Set());

  /**
   * Is Blot about to say something in the thread?
   *
   * ⚠️ A count, not a boolean, because two can overlap (a second suggestion while
   * the first is still writing, or Complete straight after one). With a flag the
   * first to finish would clear the indicator under the second.
   */
  const [saying, setSaying] = useState(0);

  /**
   * Has the owner asked for the closing word? The ending is pressed for, not
   * pushed. The dock stays with all three ticked and offers a button, and this is
   * what that button sets.
   */
  const [finaleShown, setFinaleShown] = useState(false);

  /**
   * Put one of Blot's walkthrough lines in the thread, as a real message.
   *
   * It is a message so it lands at the bottom. The derived transcript draws above
   * every message, so lines rendered there would be out of sight after a real
   * conversation.
   *
   * ⚠️ Best effort, always. The caller has already recorded the tick or click, so
   * a failed write costs the line in the thread and nothing else.
   */
  const sayInThread = useCallback(async (taskId) => {
    /**
     * ⚠️ The indicator goes up on the click, before anything is awaited, so the
     * round trip and the dock's flight never read as a missed press.
     */
    setSaying((n) => n + 1);
    /**
     * ⚠️ Scroll the chat to the bottom at the click, before the round trip. The
     * indicator is already growing the transcript, and the panel's follow mode
     * only scrolls for height changes it is armed for. Otherwise a press while
     * scrolled up writes the answer below the fold.
     */
    followChat();
    try {
      /**
       * ⚠️ The dock's flight runs alongside the write, not after it. The first pick
       * ends the walkthrough and sends the task list up to the composer (a shared
       * layoutId, 0.45s, see TutorialTasksDock). Both clocks start at the click,
       * so the wait is whichever is slower rather than the sum.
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
       * ⚠️ The panel owns the message list, not this context. Its SWR is keyed on
       * the conversation several trees away, so an event puts the new row on
       * screen. Same shape as `blot:products-saved`.
       */
      window.dispatchEvent(new CustomEvent("blot:tutorial-choice"));
    } catch {
      // Nothing the owner can act on, and the click is already recorded.
    } finally {
      // ⚠️ `finally`, so a failed write still takes the indicator down.
      setSaying((n) => Math.max(0, n - 1));
    }
  }, []);

  /**
   * The three activation items. Written even with no tutorial on the account.
   *
   * ⚠️ Picking also puts Blot's answer in the thread. The tick is what the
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
   * The ending is written into the thread as a row so it lands at the bottom.
   * The flag still flips: the dock reads it to leave and the rail to glow.
   */
  const showFinale = useCallback(() => {
    setFinaleShown(true);
    sayInThread(FINALE_CHOICE_ID);
  }, [sayInThread]);

  /**
   * The moment the gate comes off.
   *
   * Fired from an effect rather than the last click, because the last step can
   * land as a poll result (Meta connects in a popup). The ref stops the effect
   * firing again on the render the write causes.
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
   * It exists to be shown. The step is settled by evidence in the database, so
   * without a visible check the row sits unticked through the autosave debounce,
   * the PATCH and the read with nothing on screen.
   *
   * ⚠️ Not SWR's `isValidating`. That is also true on every routine poll, so a row
   * driven by it would blink "checking" every four seconds.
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
   * ⚠️ It lives here so two surfaces cannot disagree. The step card owns retry and
   * skip, the jobs card above the composer owns the progress row, and both read
   * it through useTutorialJobs. State inside that hook would give each mount its
   * own copy.
   *
   * Session state, not stored. A failure is about this attempt, and persisting it
   * would show a stale error over a job that was retried and worked.
   */
  const [jobFailures, setJobFailures] = useState({});
  const noteJobFailure = useCallback((job, reason) => {
    setJobFailures((f) => (f[job] === reason ? f : { ...f, [job]: reason }));
  }, []);

  /**
   * Is one of Meta's own connect dialogs on screen right now?
   *
   * `metaConnected` flips as soon as a spendable ad account lands, several clicks
   * before the owner is done with the pixel picker. The walkthrough waits on this
   * instead. See heldForMetaModal.
   *
   * ⚠️ A count, not a boolean. Two dialogs hand over within the same flow (ad
   * account, then pixel), and with a plain flag the first one unmounting would
   * report "closed" while the second was opening.
   *
   * ⚠️ Session state, never persisted. It answers "is a dialog open", so a reload
   * mid-flow releases the walkthrough rather than stranding it.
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
 * ⚠️ The fallback is "no gate", for a component rendered outside the provider.
 * A missing provider degrades to the unrestricted product, never a locked one.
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
