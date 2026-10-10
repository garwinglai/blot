"use client";

import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import useSWR from "swr";
import { readVisitFromDocument } from "@/lib/admin/impersonation";
import { isPageAuditFresh, serverProductScanFailure } from "@/lib/tutorial/jobStatus";
import { followChat } from "@/lib/tutorial/followChat";
import { readTutorialHint, writeTutorialHint } from "@/lib/tutorial/tutorialHint";
import {
  activeTask as activeTaskOf,
  allTasksDone,
  canResume,
  highlightFeatures,
  isGated,
  isTutorialSettling,
  showsChecklist,
  tasksDone as tasksDoneOf,
  tasksFinished as tasksFinishedOf,
  unlockedFeatures,
} from "@/lib/tutorial/tutorialSteps";
import {
  CHOICE_META_KEY, FINALE_CHOICE_ID, choiceMessageContent, taskForChoiceId, tutorialTaskOf,
} from "@/lib/tutorial/choiceMessage";
import { TUTORIAL_OPEN_CHAT_EVENT } from "@/lib/tutorial/tutorialSend";
import { markTaskChatReady, noteTaskChatOpened } from "@/lib/tutorial/taskChats";

const TutorialContext = createContext(null);

/** How long the chat may be held waiting for the walkthrough. See `holdExpired`. */
const HOLD_CEILING_MS = 8000;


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
      const p = latest.progress || {};
      // Meta connects in a popup and a panel, not in this tree.
      if (p.introduced?.meta && !s.metaConnected) return 4000;
      /**
       * ⚠️ A task finishes server-side (an ad renders, an analysis saves, a build
       * writes its plan), where this tree cannot hear it, so a started task polls
       * until its evidence lands.
       */
      if (p.mode === "tutorial" && activeTaskOf(p, s)) return 8000;
      // A pull the server says has ended is not outstanding, or this polls forever.
      const jobOutstanding =
        (p.done?.site_scan && !s.hasProducts && !serverProductScanFailure(p, s)) ||
        (p.done?.page_scan && !isPageAuditFresh(p.done.page_scan, s));
      return jobOutstanding ? 8000 : 0;
    },
  });

  const progress = data?.progress || null;
  const signals = useMemo(() => data?.signals || {}, [data?.signals]);
  const tasks = useMemo(() => data?.tasks || {}, [data?.tasks]);
  const mode = progress?.mode || null;
  const taskConversations = useMemo(() => progress?.task_conversations || {}, [progress?.task_conversations]);
  const taskConversationIds = useMemo(() => Object.values(taskConversations), [taskConversations]);

  /**
   * ⚠️ `active` means the gate is on: at the intro and during the tutorial. A
   * skipped or finished account is not active, and an admin viewing someone
   * else's account never is (the visit is read-only, so every write would fail).
   */
  const active = Boolean(data?.active) && isGated(progress) && !impersonating;
  const inTutorial = active && mode === "tutorial";
  const tasksDoneKey = JSON.stringify(tasksDoneOf(signals));
  const tasksDone = useMemo(() => JSON.parse(tasksDoneKey), [tasksDoneKey]);
  const tasksSkipped = useMemo(() => progress?.tasks_skipped || {}, [progress?.tasks_skipped]);
  const currentTask = inTutorial ? activeTaskOf(progress, signals) : null;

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

  const unlocked = active ? unlockedFeatures(progress, signals) : null;
  /**
   * ⚠️ Memoised on its contents. A fresh Set each render is a fresh identity in
   * the context value's dependencies, which would re-render every consumer.
   */
  const highlightKey = active ? [...highlightFeatures(progress, signals)].sort().join(",") : "";
  const highlight = useMemo(
    () => new Set(highlightKey ? highlightKey.split(",") : []),
    [highlightKey],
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
      if (!progress && !body.task) return queueRef.current;
      if (impersonating) return queueRef.current;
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
    [progress, impersonating, mutate],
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

  /** One field of progress, written once. Every writer below is this shape. */
  const writeOnce = useCallback(
    (body, field, key) => {
      if (!progress || (key ? progress[field]?.[key] : progress[field])) return;
      const at = new Date().toISOString();
      const patch = key ? { [field]: { ...(progress[field] || {}), [key]: at } } : { [field]: at };
      write(body, { ...data, progress: { ...progress, ...patch } });
    },
    [data, progress, write],
  );

  /**
   * The intro's choice. "tutorial" only from the intro; "skipped" at any time,
   * which drops the gate on the spot.
   */
  const chooseMode = useCallback(
    (next) => {
      if (!progress || (next === "tutorial" && mode) || (next === "skipped" && mode === "skipped")) return;
      write({ mode: next }, {
        ...data,
        active: next !== "skipped",
        progress: { ...progress, mode: next, mode_at: new Date().toISOString() },
      });
    },
    [data, progress, mode, write],
  );

  const startTask = useCallback((id) => writeOnce({ start_task: id }, "tasks_started", id), [writeOnce]);
  const skipTask = useCallback((id) => writeOnce({ skip_task: id }, "tasks_skipped", id), [writeOnce]);

  /**
   * The analysis task's pick, stored with the server's clock so a reload knows the
   * read is running and does not offer to start (and pay for) a second one.
   */
  const recordAnalysisPick = useCallback(
    (campaign) => {
      if (!progress) return;
      const at = new Date().toISOString();
      write({ analysis_campaign: campaign, done: "analysis_run" }, {
        ...data,
        progress: {
          ...progress,
          analysis_campaign: { ...campaign, at },
          done: { ...(progress.done || {}), analysis_run: at },
        },
      });
    },
    [data, progress, write],
  );
  const markIntroduced = useCallback((key) => writeOnce({ introduced: key }, "introduced", key), [writeOnce]);
  const markVisited = useCallback((panel) => writeOnce({ visited: panel }, "visited", panel), [writeOnce]);
  const dismissChecklist = useCallback(
    () => writeOnce({ dismiss_checklist: true }, "checklist_dismissed_at"),
    [writeOnce],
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
   * Has the owner asked for the closing word? The ending is pressed for, not
   * pushed. The dock stays with all three ticked and offers a button, and this is
   * what that button sets.
   */
  const [finaleShown, setFinaleShown] = useState(false);

  /** Ask the chat panel to open a chat. It lives under WorkspaceProvider; see TutorialPanelWatcher. */
  const openChat = useCallback((conversationId) => {
    if (conversationId) window.dispatchEvent(new CustomEvent(TUTORIAL_OPEN_CHAT_EVENT, { detail: { conversationId } }));
  }, []);

  /**
   * Back into a skipped tutorial, in its own thread, where the task strip lives.
   *
   * ⚠️ The thread is opened here, not left to useTutorialConversation. That only
   * steers on the way in, so an owner who has already been in it this session
   * would stay in whatever chat they were in, with no strip to resume from.
   */
  const resumeTutorial = useCallback(() => {
    if (!canResume(progress, signals)) return;
    write({ mode: "tutorial" }, {
      ...data,
      active: true,
      progress: { ...progress, mode: "tutorial", mode_at: new Date().toISOString() },
    });
    openChat(progress.conversation_id);
  }, [data, progress, signals, write, openChat]);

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
  const sayInThread = useCallback((taskId) => {
    const task = taskForChoiceId(taskId);
    if (!task) return;
    /**
     * ⚠️ WHICH CHAT. A beat goes to its task's own chat (see tutorialTaskOf),
     * where the work happened. The finale goes to the tutorial's thread.
     */
    const taskKey = tutorialTaskOf(task);
    const known = (taskKey && progress?.task_conversations?.[taskKey]) || progress?.conversation_id;
    /**
     * ⚠️ ON SCREEN AT THE CLICK, SAVED BEHIND IT. The words are scripted, so
     * there is nothing to wait for: the row is built here with an id made here,
     * and the server saves it under that same id. The refetch after the save then
     * finds the row it already has, so nothing remounts or types twice.
     */
    const id = crypto.randomUUID();
    // Only a row THIS session created types; see freshChoiceIds.
    setFreshChoiceIds((prev) => new Set([...prev, id]));
    const message = {
      id,
      role: "assistant",
      content: choiceMessageContent(task),
      metadata: { [CHOICE_META_KEY]: task.id },
      created_at: new Date().toISOString(),
    };
    // The panel owns the message list, so an event puts the row on screen.
    window.dispatchEvent(new CustomEvent("blot:tutorial-choice", { detail: { message, conversationId: known } }));
    followChat();
    /**
     * ⚠️ QUEUED BEHIND THE PROGRESS WRITES, so the route reads the task's chat
     * after the pick that recorded it has landed.
     */
    queueRef.current = queueRef.current.then(async () => {
      try {
        const res = await fetch("/api/tutorial/choice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: taskId, id }),
        });
        await res.json().catch(() => ({}));
      } catch {
        // Nothing the owner can act on, and the click is already recorded.
      }
      // The saved list replaces the local one: the same row, or none if it failed.
      window.dispatchEvent(new CustomEvent("blot:tutorial-choice-saved", { detail: { conversationId: known } }));
    });
  }, [progress?.task_conversations, progress?.conversation_id]);

  /**
   * The three activation flags. Written even with no tutorial on the account, by
   * the work that earns them (see taskSignals), and read by the review prompt.
   */
  const markTask = useCallback(
    (signal) => {
      if (!signal || tasks[signal]) return;
      write({ task: signal }, { ...data, tasks: { ...tasks, [signal]: true } });
    },
    [data, tasks, write],
  );

  /**
   * The owner picked a task, in the strip above the composer or on the intro.
   * Each task runs in a chat of its own (see tutorialTaskOf), and the task's card
   * is drawn at the top of that chat (TutorialTaskChatPrelude).
   *
   * ⚠️ INSTANT, SO NOTHING IS AWAITED. The chat's id is made here, recorded in
   * the pick's own progress write and opened on the spot, while
   * /api/tutorial/task-chat makes the row alongside. The chat panel holds a
   * chat it knows was opened this way instead of treating it as a bad link (see
   * taskChats.js). It used to wait on a write, a create, a message and a reread.
   *
   * ⚠️ From the intro, picking a task IS starting the tutorial, and it goes in
   * that same ONE write. Two would build the second's optimistic copy on the
   * progress from before the first, and the strip would flash back to the intro.
   */
  const pickTask = useCallback(
    (id) => {
      if (!progress) return;
      const existing = progress.task_conversations?.[id];
      const chatId = existing || crypto.randomUUID();
      const at = new Date().toISOString();
      const next = { ...progress };
      const body = {};
      if (!mode) Object.assign(next, { mode: "tutorial", mode_at: at }), (body.mode = "tutorial");
      if (!progress.tasks_started?.[id]) {
        next.tasks_started = { ...(progress.tasks_started || {}), [id]: at };
        body.start_task = id;
      }
      if (!existing) {
        next.task_conversations = { ...(progress.task_conversations || {}), [id]: chatId };
        body.task_chat = { task: id, id: chatId };
      }
      if (Object.keys(body).length) write(body, { ...data, active: true, progress: next });

      if (!existing) {
        noteTaskChatOpened(chatId);
        // The card types out once, in the session that opened the chat. See freshChoiceIds.
        setFreshChoiceIds((prev) => new Set([...prev, chatId]));
        fetch("/api/tutorial/task-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task: id, id: chatId }),
        })
          .catch(() => {})
          .finally(() => markTaskChatReady(chatId));
      }
      openChat(chatId);
    },
    [progress, mode, data, write, openChat],
  );

  /**
   * A task's result just landed: Blot says what it opened, in its own message
   * so it reads below the result. Once per topic, so the effect cannot repeat.
   *
   * ⚠️ The variant is picked BEFORE the topic is marked introduced. Marking
   * first would make every first-time intro the short one.
   */
  const beatRef = useRef(new Set());
  const sayBeat = useCallback(
    (task, id, introduces) => {
      if (beatRef.current.has(task) || progress?.done?.[`${task}_said`]) return;
      beatRef.current.add(task);
      markDone(`${task}_said`);
      sayInThread(id);
      introduces.forEach((key) => markIntroduced(key));
    },
    [progress?.done, markDone, sayInThread, markIntroduced],
  );
  useEffect(() => {
    if (!inTutorial || !tasksDone.ad) return;
    sayBeat("ad", progress?.introduced?.brandkit ? "ad_done_soft" : "ad_done", ["creatives", "brandkit"]);
  }, [inTutorial, tasksDone.ad, progress?.introduced?.brandkit, sayBeat]);
  useEffect(() => {
    if (!inTutorial || !tasksDone.analysis) return;
    sayBeat("analysis", progress?.introduced?.auto_agent ? "analysis_done_soft" : "analysis_done", ["auto_agent"]);
  }, [inTutorial, tasksDone.analysis, progress?.introduced?.auto_agent, sayBeat]);
  // One message, four topics. CampaignBeat picks full or short per topic from when
  // each was introduced against when this was said, so no id per combination.
  useEffect(() => {
    if (!inTutorial || !tasksDone.campaign) return;
    sayBeat("campaign", "campaign_done", ["auto_agent", "brandkit", "meta"]);
  }, [inTutorial, tasksDone.campaign, sayBeat]);

  /**
   * Report each task's result the first time this tree sees it, for measurement
   * (see tutorialEvents). The server stamps it once, so repeats are harmless.
   */
  const reportedRef = useRef(new Set());
  useEffect(() => {
    if (!inTutorial) return;
    for (const [task, isDone] of Object.entries(tasksDone)) {
      if (!isDone || reportedRef.current.has(task) || progress?.tasks_finished_at?.[task]) continue;
      reportedRef.current.add(task);
      write({ task_finished: task });
    }
  }, [inTutorial, tasksDone, progress?.tasks_finished_at, write]);

  /**
   * The owner asked for the closing word.
   *
   * The ending is written into the thread as a row so it lands at the bottom.
   * The flag still flips: the dock reads it to leave and the rail to glow.
   */
  const showFinale = useCallback(() => {
    setFinaleShown(true);
    sayInThread(FINALE_CHOICE_ID);
    // The finale is written to the tutorial's thread; the owner is usually in a task's chat.
    openChat(progress?.conversation_id);
  }, [sayInThread, openChat, progress?.conversation_id]);

  /**
   * The moment the third task's result lands, the tutorial is over.
   *
   * Fired from an effect rather than a click, because a result lands as a poll
   * (an ad renders, an analysis saves). The ref stops it firing again on the
   * render the write causes.
   */
  const completingRef = useRef(false);
  useEffect(() => {
    if (!inTutorial || !allTasksDone(signals, progress) || completingRef.current) return;
    completingRef.current = true;
    write({ complete: true }, {
      ...data,
      active: false,
      progress: { ...progress, completed_at: new Date().toISOString() },
    });
    showFinale();
  }, [inTutorial, signals, data, progress, write, showFinale]);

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
  const [sessionFailures, setJobFailures] = useState({});
  const noteJobFailure = useCallback((job, reason) => {
    setJobFailures((f) => (f[job] === reason ? f : { ...f, [job]: reason }));
  }, []);

  /**
   * ⚠️ After a reload the session is empty, so the product pull's failure comes
   * from the server instead (serverProductScanFailure). Without it the products
   * step waits on a pull that already ended, forever. A key this session has set,
   * even back to null on a retry, wins: it is the newer answer.
   */
  const serverProductsFailure = serverProductScanFailure(progress, signals);
  const jobFailures = useMemo(
    () => ("products" in sessionFailures || !serverProductsFailure
      ? sessionFailures
      : { ...sessionFailures, products: serverProductsFailure }),
    [sessionFailures, serverProductsFailure],
  );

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
   * Did the tutorial finish during THIS session? The celebration is a one-off: it
   * must not replay a week later, and skipping is not finishing.
   */
  const completed = Boolean(progress?.completed_at);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const sawOpenRef = useRef(false);
  useEffect(() => {
    if (inTutorial) sawOpenRef.current = true;
    else if (completed && sawOpenRef.current) {
      sawOpenRef.current = false;
      setJustUnlocked(true);
    }
  }, [inTutorial, completed]);

  const value = useMemo(
    () => ({
      active,
      inTutorial,
      mode,
      isLoading,
      settling,
      highlight,
      isUnlocked,
      progress,
      signals,
      tasks,
      tasksDone,
      tasksSkipped,
      tasksFinished: tasksFinishedOf(progress, signals),
      currentTask,
      showChecklist: !impersonating && showsChecklist(progress, signals),
      canResume: !impersonating && canResume(progress, signals),
      conversationId: progress?.conversation_id || null,
      // The chat each task runs in, by task id. See tutorialTaskOf.
      taskConversations,
      taskConversationIds,
      // Whether the tutorial has ever run on this account, finished or not.
      enrolled: Boolean(progress?.started_at),
      completed: Boolean(progress?.completed_at),
      justUnlocked,
      clearJustUnlocked: () => setJustUnlocked(false),
      jobFailures,
      noteJobFailure,
      recheckingProducts,
      metaModalOpen: metaModals > 0,
      reportMetaModal,
      finaleShown,
      showFinale,
      freshChoiceIds,
      markDone,
      linkConversation,
      markTask,
      chooseMode,
      resumeTutorial,
      pickTask,
      skipTask,
      recordAnalysisPick,
      markIntroduced,
      markVisited,
      dismissChecklist,
      refresh: mutate,
    }),
    [
      active, inTutorial, mode, isLoading, settling, highlight, isUnlocked, progress, signals, tasks, taskConversations, taskConversationIds,
      tasksDone, tasksSkipped, currentTask, impersonating, justUnlocked, jobFailures, noteJobFailure, recheckingProducts,
      metaModals, reportMetaModal, finaleShown, showFinale, freshChoiceIds, markDone,
      linkConversation, markTask, chooseMode, resumeTutorial, pickTask, skipTask, recordAnalysisPick, markIntroduced, markVisited, dismissChecklist, mutate,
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
  inTutorial: false,
  mode: null,
  isLoading: false,
  settling: false,
  highlight: null,
  isUnlocked: () => true,
  progress: null,
  signals: {},
  tasks: {},
  tasksDone: {},
  tasksSkipped: {},
  tasksFinished: {},
  currentTask: null,
  showChecklist: false,
  canResume: false,
  conversationId: null,
  taskConversations: {},
  taskConversationIds: [],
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
  markDone: () => {},
  linkConversation: () => {},
  markTask: () => {},
  chooseMode: () => {},
  resumeTutorial: () => {},
  pickTask: () => {},
  skipTask: () => {},
  recordAnalysisPick: () => {},
  markIntroduced: () => {},
  markVisited: () => {},
  dismissChecklist: () => {},
  refresh: () => {},
};

export function useTutorial() {
  return useContext(TutorialContext) || OPEN;
}
