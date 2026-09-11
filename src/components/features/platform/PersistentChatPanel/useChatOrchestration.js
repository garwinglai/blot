"use client";

import { useEffect, useCallback, useState, useMemo, useRef, } from "react";
import { useParams } from "next/navigation";
import { useUser, useAssets, useChat, useConversations, useProducts, useDesktopNotification } from "@/hooks";
import { usePlan } from "@/hooks/usePlan";
import { useBrandKit } from "@/hooks/brand";
import { isVideoFile } from "@/hooks/brand/useAssets";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTutorialConversation } from "@/components/features/tutorial";
import { useHomeScroll } from "@/components/features/home/useHomeScroll";
import { isHistoryLoading, isEmptyThread as isThreadEmpty } from "@/hooks/chat/chatColumnState";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";
import { resolveMentionsFromText } from "@/components/features/chat/ChatInput/utils/resolveMentions";
import { getUserTimeZone } from "@/lib/utils/timezone";
import { clearLedger } from "@/lib/ads/business/editLedger";
import { buildLedgerRevert } from "@/lib/ads/business/ledgerRevert";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import { gateCreditsOrSignal } from "@/lib/billing/preflightClient";
import { useTrialStatus } from "@/hooks/billing/useTrialStatus";

/**
 * Orchestrates conversation lifecycle: hooks, state derivation, handlers.
 * Keeps PersistentChatPanel as a thin render shell.
 */
export function useChatOrchestration() {
  const params = useParams();
  const idSegments = params?.id;
  const conversationId = Array.isArray(idSegments) ? idSegments[0] ?? null : null;

  // Callback refs so useHomeScroll re-attaches its observers when ActiveView mounts.
  // scrollContainerEl is the overflow:auto box; innerContentEl is the content
  // div inside it — observed for height changes to drive auto-scroll.
  const [scrollContainerEl, setScrollContainerEl] = useState(null);
  const [innerContentEl, setInnerContentEl] = useState(null);
  const { userName } = useUser();
  const { assets, uploadFile: uploadImageFile, uploadVideo } = useAssets();
  // One upload entry point for chat, routed by media type. Videos can't go
  // through /api/assets/upload: that writes to the `assets` bucket and is
  // capped by the Vercel request body limit. uploadVideo mints a signed URL,
  // uploads straight to the `videos` bucket, then finalizes the asset row —
  // so a video dropped in chat is saved to the user's library like any other
  // asset. Both return the same asset shape, so callers don't branch.
  const uploadFile = useCallback(
    (file) => (isVideoFile(file) ? uploadVideo(file) : uploadImageFile(file)),
    [uploadVideo, uploadImageFile],
  );
  const { products } = useProducts();
  const { activePanel, panelData, chatScope, newChatSignal, librarySignal, openConvRequest, openPanel, closePanel, setActiveConversationId } = useWorkspace();
  // Is the draft already on screen? The Plans panel merged into Campaigns, so
  // "the panel showing this draft" is the Campaigns panel in its draft view —
  // NOT a panel of its own. Every auto-open below asks this before sliding the
  // panel open over something the user is already looking at.
  const draftPanelOpen = activePanel === "campaigns" && !!panelData?.draftView;
  const newChatSignalRef = useRef(newChatSignal);
  const librarySignalRef = useRef(librarySignal);
  const openConvSeqRef = useRef(openConvRequest?.seq ?? 0);

  const {
    conversations, currentId, createConversation, navigateToConversation,
    selectConversation, updateConversationTitle, deleteConversation, deleteAllConversations, resetConversation,
    refresh, isLoading: isConversationsLoading,
    isLoadingMore: isConversationsLoadingMore, hasMore: conversationsHasMore, loadMore: loadMoreConversations,
  } = useConversations(conversationId);

  /**
   * The welcome tutorial lives in a conversation of its own, and this is what
   * mints it and keeps the owner in it. Mounted here rather than in the panel
   * because everything it needs — the create call, the navigate, the current id
   * — is already in hand at this level, and duplicating that plumbing one layer
   * up is how two surfaces end up disagreeing about which chat is open. Does
   * nothing at all on an account with no tutorial running.
   */
  useTutorialConversation({ currentId, createConversation, navigateToConversation });

  // Publish the active conversation id to the workspace so sibling panels (e.g.
  // ResearchPanel) have a reliable identity. currentId is the source of truth —
  // it updates on new chat (→ null) and on switches that use replaceState, which
  // route params miss.
  useEffect(() => {
    setActiveConversationId(currentId ?? null);
  }, [currentId, setActiveConversationId]);

  const {
    messages, conversationData, conversationMissing, isLoading, isFetchingConversation,
    streamingContent, ackContent, streamingPromptForChoice, thinkingStep,
    pipelineSteps, error, activePlanId, streamingPlanData, streamingPlanPending,
    sendMessage, abort: abortChat, clearError, refetchMessages, appendLocalNotice,
    latestPlanMessageId, planRevising, updateMessagePlanData,
    loadOlder, hasMoreOlder, isLoadingOlder,
  } = useChat(currentId);

  // A /c/<id> that no longer resolves — a deleted chat, a stale link, another
  // account's id — used to leave the panel on a permanently empty conversation.
  // Drop the id and open a new chat instead. resetConversation only rewrites the
  // path segment, so an open panel (?panel=…) survives.
  useEffect(() => {
    if (conversationMissing) resetConversation();
  }, [conversationMissing, resetConversation]);

  // Desktop notifications for finished replies when the user is on another tab/app.
  // Mounted once here (PersistentChatPanel is the single persistent chat surface);
  // it listens for the blot:assistant-response-done event useChat dispatches.
  const { ensurePermission: ensureNotifyPermission } = useDesktopNotification();

  const [showLibrary, setShowLibrary] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  const [pendingMessage, setPendingMessage] = useState(null);
  const [outOfCredits, setOutOfCredits] = useState({ open: false, plan: "free" });

  // Pre-flight credit gate for actions that fire an LLM/gen turn while carrying
  // staged work (the edit ledger, a regen). Returns true if the action may
  // proceed. On insufficient credits it opens the out-of-credits modal (via the
  // shared blot:out-of-credits signal below) and returns false so the caller can
  // KEEP the user's staged work instead of clearing it into a 402. Fails OPEN on
  // a transport error — the server gate on the turn is the real backstop, so a
  // status blip never blocks a payer.
  const ensureCredits = useCallback(() => gateCreditsOrSignal(), []);

  // The out-of-credits modal lives here, but the gate fires from components that
  // can't reach it (regen banner, report cards). They raise blot:out-of-credits;
  // we own the modal state, so open it here. One modal, many callers.
  useEffect(() => {
    function onOOC(e) {
      setOutOfCredits({
        open: true,
        plan: e?.detail?.plan || "free",
        heldBack: e?.detail?.heldBack || false,
        purchasedDollars: e?.detail?.purchasedDollars || 0,
      });
    }
    window.addEventListener("blot:out-of-credits", onOOC);
    return () => window.removeEventListener("blot:out-of-credits", onOOC);
  }, []);

  // The trial clock. Read here for ONE reason beyond display: handleSend blocks
  // on `trialExpired` so an expired trial never gets an optimistic bubble and a
  // stream it is about to lose. The pill keeps this warm, so the check is free.
  const { expired: trialExpired } = useTrialStatus();

  // Trial expiry — a THIRD billing modal, distinct from both of the others. The
  // credit modal is about a balance, the free-limit modal is about a count, this
  // one is about a date. Raised by preflightClient before an action fires and by
  // the chat error path when a turn is refused mid-flight.
  const [trialOver, setTrialOver] = useState({ open: false, plan: "free" });
  useEffect(() => {
    function onTrialOver(e) {
      setTrialOver({ open: true, plan: e?.detail?.plan || "free" });
    }
    window.addEventListener("blot:trial-over", onTrialOver);
    return () => window.removeEventListener("blot:trial-over", onTrialOver);
  }, []);

  // Free-plan count limit (1 campaign push, 1 analysis run) — distinct from the
  // credit modal. Button flows (push, reanalyze) that get a 402 free_limit raise
  // blot:free-limit; we own the modal, so open it here.
  const [freeLimit, setFreeLimit] = useState({ open: false, limit: null });
  useEffect(() => {
    function onFreeLimit(e) {
      setFreeLimit({ open: true, limit: e?.detail?.limit || "campaign" });
    }
    window.addEventListener("blot:free-limit", onFreeLimit);
    return () => window.removeEventListener("blot:free-limit", onFreeLimit);
  }, []);
  const [homeResetKey, setHomeResetKey] = useState(0);
  const [planViewed, _setPlanViewed] = useState(false);
  const [pageAuditViewed, _setPageAuditViewed] = useState(false);

  // Persist planViewed per conversation so it survives reload
  const setPlanViewed = useCallback((val) => {
    _setPlanViewed(val);
    if (val && currentId) {
      try { localStorage.setItem(`blot:planViewed:${currentId}`, "1"); } catch {}
    }
  }, [currentId]);

  // Same for the page analysis, and kept separate on purpose: opening the campaign draft says
  // nothing about whether the owner has read what Blot found on their landing page, and a pill
  // that stops inviting on someone else's click is a pill that never got looked at.
  const setPageAuditViewed = useCallback((val) => {
    _setPageAuditViewed(val);
    if (val && currentId) {
      try { localStorage.setItem(`blot:pageAuditViewed:${currentId}`, "1"); } catch {}
    }
  }, [currentId]);
  // First entry after onboarding is WorkspaceContext's business now — the
  // welcome tour covers the whole workspace, not just this column.

  function displayMessages() {
    const base = pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
    // Hide the seed turn auto-fired when a chat opens from a notification, so Blot
    // reads as proactively explaining the alert rather than answering an injected
    // question. The message is still persisted + sent (the LLM sees it) — just not rendered.
    return base.filter((m) => !m?.metadata?.seed_hidden);
  }

  const chatImages = useMemo(() => {
    return extractImagesFromMessages(displayMessages(), assets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, pendingMessage, assets]);

  const resolvedPlanId = activePlanId || conversationData?.conversation?.metadata?.active_plan_id || null;
  const { plan, isLoading: isPlanLoading, error: planError, updatePlan, pushToMeta, mutate: mutatePlan } = usePlan(resolvedPlanId);
  const { brandKit } = useBrandKit();

  const handlePlanUpdate = useCallback(async (updates, options) => {
    const updatedPlan = await updatePlan(updates, options);
    if (updatedPlan?.plan_data && resolvedPlanId) {
      updateMessagePlanData(resolvedPlanId, updatedPlan.plan_data);
    }
    return updatedPlan;
  }, [updatePlan, resolvedPlanId, updateMessagePlanData]);

  const bp = conversationData?.conversation?.metadata?.business_profile;

  // Optimistically update SWR plan cache when revision updates the same plan in-place
  useEffect(() => {
    if (streamingPlanData?.plan_id && streamingPlanData.plan_id === resolvedPlanId) {
      mutatePlan((prev) => prev ? { ...prev, plan_data: { ...prev.plan_data, ...streamingPlanData } } : prev, true);
    }
  }, [streamingPlanData, resolvedPlanId, mutatePlan]);

  useEffect(() => {
    // Restore planViewed from localStorage for this conversation
    try {
      _setPlanViewed(currentId ? localStorage.getItem(`blot:planViewed:${currentId}`) === "1" : false);
    } catch { _setPlanViewed(false); }
    try {
      _setPageAuditViewed(currentId ? localStorage.getItem(`blot:pageAuditViewed:${currentId}`) === "1" : false);
    } catch { _setPageAuditViewed(false); }
  }, [currentId]);

  // Cross-component prefill: panels (campaign actions, history, etc.) dispatch
  // `blot:chat-prefill` to drop context into the chat input. Single global
  // entry point — keeps the panels decoupled from chat state.
  useEffect(() => {
    function onPrefill(e) {
      const text = e.detail?.text;
      if (typeof text === "string" && text.length > 0) setPrefillText(text);
    }
    window.addEventListener("blot:chat-prefill", onPrefill);
    return () => window.removeEventListener("blot:chat-prefill", onPrefill);
  }, []);

  // Auto-send: callers (e.g. CampaignDetailContent's handleApprove on first-
  // time plan approval) dispatch `blot:auto-send` with `detail.text` to
  // post a user message and trigger a normal chat turn — gives the user
  // an immediate user-bubble + thinking indicator + streamed Blot response
  // with full BLOT_VOICE + BLOT_FORMAT, instead of a silent fire-and-forget
  // assistant insert. Read via ref so this listener stays stable.
  useEffect(() => {
    function onAutoSend(e) {
      const text = e?.detail?.text;
      if (typeof text !== "string" || text.length === 0) return;
      // When the caller names a campaign (e.g. the Report tab's "Chat with Blot"),
      // hard-pin the conversation to it so the turn — and every later turn, even
      // after the panel closes — stays grounded in that campaign's data.
      const campaignId = e?.detail?.campaignId || null;
      // A report card also passes the recommendation's id so the route can open the pinned chat
      // working that exact move (precise entity + the analysis's reasoning), not just the prose.
      const focusRecommendationId = e?.detail?.focusRecommendationId || null;
      // A ledger card (a check / question / manual task) passes its id so the
      // record_analysis_outcome tool resolves THIS exact row when the owner answers.
      const ledgerItemId = e?.detail?.ledgerItemId || null;
      // A plan surface (e.g. the Ad sets page) passes its planId so the chat scopes
      // to the plan the user is editing WITHOUT pinning (pinning forces analyze
      // mode). Flows to handleSend as extraMetadata.scopePlanId → pageContext.planId.
      const planId = e?.detail?.planId || null;
      // WHICH ad the click was on ("Ask Blot to build it" on an empty box). Sent
      // explicitly instead of relying on the caller's ?ad= write having landed
      // before this listener reads the URL — the ad in scope decides which box
      // Blot builds, so it can't ride on ordering.
      const adIndex = Number.isInteger(e?.detail?.adIndex) && e.detail.adIndex >= 0
        ? e.detail.adIndex
        : null;
      // A hidden seed (e.g. the manual-edit re-evaluation) reads as Blot acting on
      // its own — the user bubble is suppressed, only Blot's streamed response shows.
      const hidden = e?.detail?.hidden || false;
      // What the USER's bubble should read, when the text sent to Blot carries
      // instructions a person wouldn't type. Display only: the message Blot
      // gets is `text`, unchanged.
      const displayText =
        typeof e?.detail?.displayText === "string" && e.detail.displayText.trim()
          ? e.detail.displayText.trim()
          : null;
      // WHICH button was pressed on the card. The two mean different things — "Ask Blot" is the
      // owner asking why this was raised, "Next" is them ready to get on with it — and without
      // this the route sees the same id either way and answers both the same. That is how a
      // "read my landing page" task came back offering to read the landing page.
      const focusIntent = ["explain", "proceed"].includes(e?.detail?.intent) ? e.detail.intent : null;
      const extraBody =
        campaignId || focusRecommendationId || ledgerItemId
          ? {
              ...(campaignId ? { pin_campaign_id: campaignId } : {}),
              ...(focusRecommendationId ? { focus_recommendation_id: focusRecommendationId } : {}),
              ...(ledgerItemId ? { ledger_item_id: ledgerItemId } : {}),
              ...(focusIntent ? { focus_intent: focusIntent } : {}),
            }
          : null;
      // Already-resolved mentions (e.g. the product picked in "+ Campaign"), so
      // Blot gets the real UUID rather than having to match a title out of the
      // text — which is where it starts inventing product ids.
      const mentions = e?.detail?.mentions && typeof e.detail.mentions === "object"
        ? e.detail.mentions
        : {};
      const scopeMetaObj = {
        ...(planId ? { scopePlanId: planId } : {}),
        ...(adIndex != null ? { scopeAdIndex: adIndex } : {}),
        ...(hidden ? { seed_hidden: true } : {}),
        ...(displayText ? { display_text: displayText } : {}),
        // See handleSend: this one steers the client and never leaves it.
        ...(e?.detail?.newChat ? { force_new_conversation: true } : {}),
        // "+ Campaign" answered the who-builds-it fork already. Recorded on the
        // conversation by the route so the chat card never re-asks it.
        ...(e?.detail?.buildMethod ? { buildMethod: e.detail.buildMethod } : {}),
      };
      const scopeMeta = Object.keys(scopeMetaObj).length ? scopeMetaObj : null;
      handleSendRef.current?.(text, mentions, null, null, null, [], null, null, scopeMeta, null, extraBody);
    }
    window.addEventListener("blot:auto-send", onAutoSend);
    return () => window.removeEventListener("blot:auto-send", onAutoSend);
  }, []);

  const handleNewChat = useCallback((scopeCampaignId = null) => {
    setPendingMessage(null);
    setPrefillText(null);
    setShowLibrary(false);
    resetConversation();
    setHomeResetKey((k) => k + 1);
    // The fresh-chat nudge passes the current campaign id (a string) so the new chat stays focused on
    // it — opening the panel sets chatScope, which grounds the new conversation from persisted
    // analysis. Other callers pass no arg (or a click event), which is ignored by the string guard.
    if (typeof scopeCampaignId === "string" && scopeCampaignId) {
      openPanel("campaigns", { campaignId: scopeCampaignId });
    }
  }, [resetConversation, openPanel]);

  const handleDeleteConversation = useCallback(async (id) => {
    const isDeletingCurrent = currentId === id;
    const result = await deleteConversation(id);
    if (result && isDeletingCurrent) {
      setPendingMessage(null);
      setPrefillText(null);
      setShowLibrary(false);
      setHomeResetKey((k) => k + 1);
    }
    return result;
  }, [currentId, deleteConversation]);

  const handleDeleteAllConversations = useCallback(async () => {
    const result = await deleteAllConversations();
    if (result) {
      setPendingMessage(null);
      setPrefillText(null);
      setShowLibrary(false);
      setHomeResetKey((k) => k + 1);
    }
    return result;
  }, [deleteAllConversations]);

  useEffect(() => {
    if (newChatSignal !== newChatSignalRef.current) {
      newChatSignalRef.current = newChatSignal;
      handleNewChat();
    }
  }, [newChatSignal, handleNewChat]);

  useEffect(() => {
    if (librarySignal !== librarySignalRef.current) {
      librarySignalRef.current = librarySignal;
      setShowLibrary(true);
    }
  }, [librarySignal]);

  // Stream-state mirror — synchronous, so handleSend can branch on "is a
  // stream in flight" without a stale closure on isLoading.
  const isStreamingRef = useRef(false);
  useEffect(() => { isStreamingRef.current = isLoading; }, [isLoading]);
  // Queue of ONE — newest replaces previous queued. Flushed after the
  // in-flight send resolves (cleanly, via error, or via user-stop abort).
  // The ref is the source of truth for dispatch logic (synchronous); the
  // state mirror is what React renders the queue chip from.
  const pendingNextRef = useRef(null);
  const [queuedMessage, setQueuedMessage] = useState(null);
  // Self-ref so handleSend can dispatch the queued send without a forward
  // declaration. Set after the callback is defined.
  const handleSendRef = useRef(null);

  // Declared above handleSend so sending can scroll IMPERATIVELY. followNow is
  // identity-stable, so it costs handleSend nothing.
  const { followNow } = useHomeScroll({
    scrollContainerEl,
    innerContentEl,
    isLoading,
    conversationId: currentId,
    onLoadOlder: loadOlder,
    hasMoreOlder,
    isLoadingOlder,
  });

  const handleSend = useCallback(
    async (content, mentions, model, _ar, _layoutId, imageUrls = [], _agentType = null, _suggestion = null, extraMetadata = null, contextImageUrl = null, additionalExtraBody = null) => {
      // Submitting always means "show me what I just sent". Fire it here,
      // synchronously in the click/Enter handler, BEFORE any state update —
      // so follow mode is already on by the time React commits the optimistic
      // message and the ResizeObserver fires. Deliberately ahead of the
      // queue-if-streaming branch below: a queued send never flips isLoading,
      // so it would otherwise leave a scrolled-up reader stranded.
      // ⚠️ BEFORE followNow, BEFORE THE OPTIMISTIC BUBBLE, BEFORE ANYTHING.
      // The server gate refuses this turn anyway, but it only gets to say so
      // after the request is out — which is why an expired trial used to watch
      // its own message appear, start streaming, and only THEN meet the paywall.
      // The bubble showing up and being yanked back is the worst version of this
      // moment.
      //
      // Read from the SWR cache the countdown pill already keeps warm, so this
      // costs no round-trip. Stale or missing reads FALL THROUGH to sending and
      // let the server decide: refusing a paying customer on a stale client
      // value is far worse than one wasted request.
      if (trialExpired) {
        // A bubble AND the modal. The modal can be dismissed, and without a trace
        // in the thread the chat would sit there having visibly done nothing with
        // what the owner just typed. The bubble is local-only — nothing was sent,
        // so nothing should be written to chat_messages.
        appendLocalNotice(
          "Your free trial has ended. Pick a plan to keep going. Everything you have made is saved, and anything already running on Meta keeps running.",
          "trial_over",
        );
        window.dispatchEvent(
          new CustomEvent("blot:trial-over", { detail: { plan: "free" } }),
        );
        return;
      }

      followNow();
      // Fill in mentions from the message text when the caller didn't pass
      // any (some callers ship `null`/{}).
      // Idempotent for organic sends — they pass already-resolved mentions
      // and the resolver yields the same ids.
      // Tie the notification permission prompt to this real user gesture —
      // browsers reject requestPermission outside one. No-ops after the first
      // grant/deny, so it only ever prompts once.
      ensureNotifyPermission();

      const hasResolvedMentions =
        mentions && Object.values(mentions).some((arr) => Array.isArray(arr) && arr.length > 0);
      const effectiveMentions = hasResolvedMentions
        ? mentions
        : (content ? resolveMentionsFromText(content, { products, assets }) : (mentions || {}));

      // Queue if a stream is already in flight. Length-1 queue: latest send
      // overwrites a previously queued one (course-correction beats batching).
      if (isStreamingRef.current) {
        const payload = {
          content,
          mentions: effectiveMentions,
          model, _ar, _layoutId, imageUrls,
          _agentType, _suggestion, extraMetadata, contextImageUrl, additionalExtraBody,
        };
        pendingNextRef.current = payload;
        setQueuedMessage({ content, imageCount: Array.isArray(imageUrls) ? imageUrls.length : 0 });
        return;
      }

      /**
       * Start a FRESH conversation instead of continuing this one.
       *
       * "+ Campaign → Blot builds it" means a new campaign, and the chat it
       * happens in has to be new too: build_campaign refuses to run when a plan
       * is already in scope, so sending it into whatever thread is open lands
       * the owner on an "edit the existing plan?" card they never asked for.
       * Routed through here rather than by calling handleNewChat first, because
       * the reset is a re-render away — this closure would still read the OLD
       * currentId and send into the very conversation it just left.
       *
       * Stripped from the metadata before it goes out: it steers this client,
       * it is not something the message carries.
       */
      const forceNew = !!extraMetadata?.force_new_conversation;
      if (forceNew) {
        const { force_new_conversation: _drop, ...rest } = extraMetadata;
        extraMetadata = Object.keys(rest).length ? rest : null;
        resetConversation();
        setHomeResetKey((k) => k + 1);
      }
      const startingId = forceNew ? null : currentId;

      const wasNew = !startingId;
      if (!startingId) setPendingMessage(content);
      try {
        let convId = startingId;
        if (!convId) {
          const newConv = await createConversation({ navigate: false });
          if (!newConv) { setPendingMessage(null); return; }
          convId = newConv.id;
          navigateToConversation(convId);
          // Set a preview title from the message so the library never shows "Untitled"
          const previewTitle = content.length > 50 ? content.substring(0, 50) + "..." : content;
          // `refresh` is useSWRInfinite's mutate — `pages` is the array of page
          // objects, not a single { conversations, nextCursor }. Map the title
          // update across whichever page holds the new conversation.
          refresh(
            (pages) =>
              pages?.map((p) => ({
                ...p,
                conversations: (p?.conversations || []).map((c) =>
                  c.id === convId ? { ...c, title: previewTitle } : c
                ),
              })),
            { revalidate: false }
          );
        }
        setPendingMessage(null);
        // Build pageContext. Plan context is independent of panel state — when a
        // plan exists in this conversation, we always send it so the chat stays
        // plan-aware whether or not the side panel is open. The panel field stays
        // accurate to whatever the user is actually viewing.
        // Which plan this turn is about. An explicit scopePlanId (e.g. a UI action
        // on the Ad sets page firing blot:auto-send) wins over the conversation's
        // resolvedPlanId, so the chat scopes to the plan the user is actually
        // editing — even before Blot has "adopted" it into conversation metadata.
        const effectivePlanId = extraMetadata?.scopePlanId || resolvedPlanId;
        // Send the planId whenever the conversation is scoped to a plan — the
        // server reads plan_data fresh from the DB, so we don't gate on the plan
        // hook having loaded plan_data (which left Blot without the live structure
        // for the first turns after opening a plan). The client plan_data rides
        // along only when it's for THIS plan (else the server-fresh copy wins).
        const planContextFields = effectivePlanId
          ? {
              planId: effectivePlanId,
              ...(effectivePlanId === resolvedPlanId && plan?.plan_data ? { plan_data: plan.plan_data } : {}),
              brand_kit_summary: {
                business_name: brandKit?.business?.name || brandKit?.business_name || null,
                industry: brandKit?.business?.industry || brandKit?.industry || null,
                profit_margin_percent:
                  brandKit?.profit_margin_percent ??
                  brandKit?.business?.profit_margin_percent ??
                  brandKit?.business?.margin_percent ??
                  null,
                // AOV is intentionally not included here — it lives on plan_data.aov_cents
                // (selected product price). brandKit.aov_cents is Shopify all-channel and
                // would be optimistically biased for Meta strategy reasoning.
              },
            }
          : null;
        // chatScope is the sticky chat context — wins over the live panel state so
        // the chat stays focused on a campaign/product even if the user dismissed
        // the panel. Falls back to physical panel state for panels that don't
        // own a chat context (assets/brandkit/settings — passing hint to the AI).
        // active_ad_index — the ad this turn is about. An explicit scopeAdIndex
        // (a UI action fired from one specific ad box, e.g. "Ask Blot to build
        // it") wins over the URL: the click already said which ad, and reading
        // it back out of `?ad=` makes correctness depend on that write landing
        // first. Otherwise fall back to `?ad=N`, so ordinary typed turns still
        // scope to the ad the user has selected in the form. The chat-stream
        // route forwards it to loadCreativePhaseContext; the creative-phase
        // prompt then tells Blot which ad is open so per-ad work lands on it.
        const activeAdIndex = (() => {
          if (Number.isInteger(extraMetadata?.scopeAdIndex) && extraMetadata.scopeAdIndex >= 0) {
            return extraMetadata.scopeAdIndex;
          }
          if (typeof window === "undefined") return null;
          const raw = new URL(window.location.href).searchParams.get("ad");
          if (raw == null) return null;
          const n = Number(raw);
          return Number.isInteger(n) && n >= 0 ? n : null;
        })();

        let pageContext;
        if (chatScope || activePanel || planContextFields || activeAdIndex != null) {
          pageContext = {
            ...(chatScope
              ? chatScope
              : activePanel
                ? { panel: activePanel, ...panelData }
                : {}),
            ...(planContextFields || {}),
            ...(activeAdIndex != null ? { active_ad_index: activeAdIndex } : {}),
          };
        }
        // additionalExtraBody is how callers (e.g. handleSendQuickReply, the
        // blot:auto-send pin_campaign_id path) inject top-level request-body
        // keys for the chat stream route.
        const extraBody = {
          timeZone: getUserTimeZone(),
          ...(contextImageUrl ? { contextImageUrl } : {}),
          ...(pageContext ? { pageContext } : {}),
          ...(additionalExtraBody || {}),
        };
        if (convId) await sendMessage(content, effectiveMentions, convId, model, _ar, _layoutId, imageUrls, null, extraMetadata, Object.keys(extraBody).length ? extraBody : undefined);
        if (wasNew) {
          // Title generation runs async on the server after the stream closes.
          // Delay refresh to give the DB write time to complete.
          refresh();
          setTimeout(() => refresh(), 2000);
        }
      } catch (err) {
        if (err?.type === "trial_over") {
          // Same shape as the out-of-credits path below: one event so the modal
          // AND the composer-restore in ChatInput both fire. Different event so
          // the user is told the true reason — the deadline, not the balance.
          window.dispatchEvent(
            new CustomEvent("blot:trial-over", {
              detail: { plan: err.plan || "free", endsAt: err.endsAt || null },
            }),
          );
        }
        if (err?.type === "out_of_credits") {
          // Route through the shared signal so BOTH the modal (our listener
          // below) and the composer-restore (ChatInput) fire off one event. The
          // optimistic user bubble + thinking dots already showed while the
          // server checked, so the user got instant feedback before this.
          window.dispatchEvent(
            new CustomEvent("blot:out-of-credits", {
              detail: {
                plan: err.plan || "free",
                heldBack: err.heldBack || false,
                purchasedDollars: err.purchasedDollars || 0,
              },
            }),
          );
        }
      } finally {
        setPendingMessage(null);
        // Flush any send the user queued while this one was streaming.
        // Defer to a microtask so isStreamingRef has time to update from the
        // `isLoading: false` state change that just landed.
        const next = pendingNextRef.current;
        if (next) {
          pendingNextRef.current = null;
          setQueuedMessage(null);
          setTimeout(() => {
            handleSendRef.current?.(
              next.content, next.mentions, next.model, next._ar, next._layoutId,
              next.imageUrls, next._agentType, next._suggestion, next.extraMetadata,
              next.contextImageUrl, next.additionalExtraBody,
            );
          }, 0);
        }
      }
    },
    [currentId, createConversation, navigateToConversation, sendMessage, activePanel, panelData, chatScope, refresh, plan, resolvedPlanId, brandKit, products, assets, ensureNotifyPermission, followNow, resetConversation, trialExpired, appendLocalNotice]
  );

  // Keep the self-ref pointed at the latest closure so the queue-flush in
  // `finally` always dispatches with current dependencies.
  useEffect(() => { handleSendRef.current = handleSend; }, [handleSend]);

  // Notification-opened chat: auto-fire the analytical first turn so Blot opens
  // with the full read + suggested actions instead of the user having to ask.
  // The seed user message is hidden (seed_hidden), so it reads as Blot proactively
  // explaining. The server already injects the [NOTIFICATION CONTEXT] directive and
  // pins the campaign from conversation metadata; we just supply the trigger.
  // Fires once per conversation, only before any real turn — so a revisit (or a
  // reload after the read exists) never re-fires. If it ever fails, the static
  // greeting the server wrote is still there as the fallback.
  const notifAutoFiredRef = useRef(null);
  useEffect(() => {
    const meta = conversationData?.conversation?.metadata;
    if (!meta?.notification_context || !currentId) return;
    if (notifAutoFiredRef.current === currentId) return;
    if (isLoading || isFetchingConversation) return;
    const hasUserTurn = (messages || []).some((m) => m.role === "user");
    // The server greeting is an assistant message tagged source:"notification";
    // a real analysis is any other assistant message. Either means we're done.
    const hasRealRead = (messages || []).some(
      (m) => m.role === "assistant" && m.metadata?.source !== "notification",
    );
    if (hasUserTurn || hasRealRead) return;
    notifAutoFiredRef.current = currentId;
    const campaignId = meta.campaign_id || null;
    const prompt =
      "Walk me through what's happening here and what I should do. If there are specific moves you can make, set them up for me to approve.";
    handleSendRef.current?.(
      prompt, {}, null, null, null, [], null, null,
      { seed_hidden: true }, null,
      campaignId ? { pin_campaign_id: campaignId } : null,
    );
  }, [conversationData, currentId, messages, isLoading, isFetchingConversation]);

  // User Stop = abort the in-flight stream. The useChat catch branch handles
  // the partial-message preservation; the orchestration's queue is intentionally
  // NOT cleared on Stop — if the user typed a new message while waiting and
  // hit Stop on the prior turn, dispatch the queued one next.
  const handleStop = useCallback(() => {
    abortChat?.();
  }, [abortChat]);

  // Same Stop, reachable from outside the chat column. The plan panel's "Cancel"
  // on an in-progress ad build needs to interrupt the turn it started, and it has
  // no handle on the orchestration — mirrors the blot:auto-send seam in reverse.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    window.addEventListener("blot:chat-stop", handleStop);
    return () => window.removeEventListener("blot:chat-stop", handleStop);
  }, [handleStop]);

  // Discard the queued message — used by the queue-chip dismiss button.
  const handleCancelQueued = useCallback(() => {
    pendingNextRef.current = null;
    setQueuedMessage(null);
  }, []);

  const handleRejectWithFollowUp = useCallback((message = "No thanks, I'll pass on this.") => {
    if (currentId) handleSend(message, {}, null, null, null, []);
  }, [currentId, handleSend]);

  const handleSelectConversation = useCallback((id) => {
    selectConversation(id);
    setShowLibrary(false);
  }, [selectConversation]);

  // Workspace bridge — a panel (e.g. the Plan list) asked to open a specific
  // conversation. Switch to it unless it's already the active chat.
  //
  // Use navigateToConversation (history.replaceState) here, NOT selectConversation
  // (router.push). The panel that fired this request (PlanPanel.openPlan) just set
  // ?panel=plan&cid=<campaign> via history.replaceState. A router.push races with
  // that replaceState — it doesn't update window.location synchronously, so the
  // panel's tab-sync replaceState re-pins the OLD path and the conversation-path
  // update is dropped. The browser URL then keeps the previously-viewed
  // conversation in the path while cid points at the new plan, and a refresh loads
  // the wrong chat. navigateToConversation writes path + current search in one
  // replaceState, so it composes with the panel's writes and the URL stays correct.
  useEffect(() => {
    if (!openConvRequest || openConvRequest.seq === openConvSeqRef.current) return;
    openConvSeqRef.current = openConvRequest.seq;
    if (openConvRequest.id && openConvRequest.id !== currentId) {
      navigateToConversation(openConvRequest.id);
      setShowLibrary(false);
    }
  }, [openConvRequest, currentId, navigateToConversation]);

  const handleSendQuickReply = useCallback(
    // Third arg (extraBody) lets callers pass top-level keys to the chat
    // stream route.
    (text, extraMeta, extraBody) => handleSend(text, {}, null, null, null, [], null, null, extraMeta, null, extraBody),
    [handleSend]
  );

  const handleConfirmProductSelection = useCallback(
    (selectedUrls) => handleSend("Continue with selected images", {}, null, null, null, selectedUrls),
    [handleSend]
  );

  /**
   * Is the open chat the welcome tutorial's own thread?
   *
   * ⚠️ THE ROW'S FLAG, NOT THE TUTORIAL'S POINTER, because this has to stay true
   * forever. The three activation items live above this composer and only this
   * one, and the owner comes back to the thread long after the tutorial is
   * finished and its progress record has stopped being interesting.
   */
  const isTutorialThread = Boolean(
    conversationData?.conversation?.metadata?.welcome_tutorial,
  );

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const msgs = displayMessages();
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;

  /**
   * How many rows the server says this conversation has, or `null` while that
   * answer is still outstanding. SWR is keyed on the id, so this never reports
   * the count of the conversation we just left.
   */
  const serverMessageCount = conversationData?.messages?.length ?? null;
  const columnState = {
    conversationId: currentId,
    renderedCount: msgs.length,
    serverCount: serverMessageCount,
    isStreaming: isLoading,
    hasPendingMessage: !!pendingMessage,
  };

  // First-time fetch of a previous conversation's history (not an in-flight
  // send) and nothing rendered yet → a skeleton rather than the "Blot is
  // thinking" mascot, which reads wrong for a plain load. Both of these are
  // derived in chatColumnState, which carries the reasoning and the tests.
  const isLoadingHistory = isHistoryLoading(columnState);
  const isEmptyThread = isThreadEmpty({
    ...columnState,
    hasStreamingText: Boolean(streamingContent || ackContent),
    hasError: Boolean(error),
  });
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  const hasPlan = Boolean(resolvedPlanId);

  // Auto-close plan panel when SWITCHING CONVERSATIONS to one without a plan.
  // We explicitly do NOT close on first mount, on a new chat, or on
  // hasPlan/activePanel-only changes, because:
  //   - Initial mount: the URL has ?panel=plan&pid=X but the conversation's
  //     plan link hasn't resolved yet, so hasPlan is false transiently →
  //     the panel would close on refresh (bug #2).
  //   - Manual open (e.g., "Review new plan" CTA from a duplicate result):
  //     the plan doesn't belong to the current conversation, so hasPlan is
  //     false even though the user just asked to see it (bug #4).
  // Solution: only close when the conversation id actually CHANGES.
  const prevConvIdForPanelCloseRef = useRef(null);
  useEffect(() => {
    if (prevConvIdForPanelCloseRef.current === null) {
      prevConvIdForPanelCloseRef.current = currentId;
      return;
    }
    if (prevConvIdForPanelCloseRef.current !== currentId) {
      //   - New chat (currentId → null): the user clicked "New" in the rail, not a
      //     conversation. Whatever they were reading stays open.
      if (currentId && !hasPlan && draftPanelOpen) closePanel();
      prevConvIdForPanelCloseRef.current = currentId;
    }
  }, [currentId, hasPlan, draftPanelOpen, closePanel]);

  // Auto-open plan panel when a fresh update_plan pending action arrives.
  // The user shouldn't have to remember to open the panel before asking Blot
  // to edit a plan — Blot evaluates, surfaces the approval card, and slides
  // the panel open so the user can see the plan they're about to change.
  // Tracks the message id we last reacted to so we don't re-fire on every
  // render or when stale cards exist further up the conversation.
  const autoOpenedRef = useRef(null);
  useEffect(() => {
    if (!msgs?.length) return;
    const lastMsg = msgs[msgs.length - 1];
    if (lastMsg?.role !== "assistant") return;
    const action = lastMsg?.metadata?.pending_action;
    if (action?.action !== "update_plan") return;
    const status = lastMsg?.metadata?.pending_action_status || "pending";
    if (status !== "pending") return;
    if (autoOpenedRef.current === lastMsg.id) return;
    autoOpenedRef.current = lastMsg.id;
    if (draftPanelOpen) return;
    // The draft view renders by campaign id (CampaignDetailContent), so resolve
    // campaign_entity_id to deep-link the plan being edited — from the loaded
    // plan first, else the latest CampaignLinkCard metadata in the thread.
    let campaignId = plan?.campaign_entity_id || null;
    if (!campaignId) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const cid = msgs[i]?.metadata?.campaign_entity_id;
        if (cid) { campaignId = cid; break; }
      }
    }
    if (campaignId) openPanel("campaigns", { campaignId, draftView: true });
  }, [msgs, draftPanelOpen, openPanel, resolvedPlanId, plan]);

  // Auto-open the plan panel when a freshly BUILT plan lands (build_campaign or
  // propose_plan_document). The "View plan" pill still shows, but the user
  // shouldn't have to click to see the plan they just asked for — slide it open
  // immediately. Drafts force the "plan" tab, which stacks the brief and the
  // creatives, so a unified build's ads fill in live right below the brief.
  // One-shot per message id (mirrors the update_plan auto-open above).
  const autoOpenedPlanDocRef = useRef(null);
  useEffect(() => {
    if (!msgs?.length) return;
    const lastMsg = msgs[msgs.length - 1];
    if (lastMsg?.role !== "assistant") return;
    const meta = lastMsg?.metadata || {};
    if (!meta.plan_id || !meta.plan_data) return;
    if (autoOpenedPlanDocRef.current === lastMsg.id) return;
    autoOpenedPlanDocRef.current = lastMsg.id;
    if (draftPanelOpen) return;
    let campaignId = meta.campaign_entity_id || plan?.campaign_entity_id || null;
    if (!campaignId) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const cid = msgs[i]?.metadata?.campaign_entity_id;
        if (cid) { campaignId = cid; break; }
      }
    }
    if (!campaignId) return;
    openPanel("campaigns", { campaignId, draftView: true });
    setPlanViewed(true);
  }, [msgs, draftPanelOpen, openPanel, plan, setPlanViewed]);

  // Reset auto-open tracking when switching conversations so a new conversation
  // can re-trigger the auto-open if it has its own update_plan card.
  useEffect(() => {
    autoOpenedRef.current = null;
    autoOpenedPlanDocRef.current = null;
  }, [currentId]);

  /**
   * Which landing-page analysis the "View Page Analysis" pill opens.
   *
   * ⚠️ THREE SOURCES, IN THIS ORDER, BECAUSE EACH COVERS A HOLE THE OTHERS LEAVE.
   *   1. The conversation's own metadata. Written by runBlot at the end of the turn, so it
   *      survives a reload and does not depend on any message being rendered — the pill is chrome
   *      on the composer, not a card in the thread.
   *   2. The loaded plan. On the turn the campaign is built, the conversation row is written after
   *      the stream closes; this is already in hand from usePlan and fills that gap.
   *   3. The messages. Covers scrolling back into an older conversation whose metadata predates
   *      this, and reads most-recent-first so a re-analysis wins over the read it replaced.
   *
   * The plan's copy lives on `destination_check` rather than in a field of its own — see
   * checkPlanDestination, which stamps it where the Review step already reads.
   */
  const pageAuditId = useMemo(() => {
    const fromConversation = conversationData?.conversation?.metadata?.active_page_audit_id;
    if (fromConversation) return fromConversation;
    const fromPlan = plan?.plan_data?.destination_check?.audit_id;
    if (fromPlan) return fromPlan;
    if (Array.isArray(msgs)) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const meta = msgs[i]?.metadata;
        const id = meta?.page_audit_id || meta?.plan_data?.destination_check?.audit_id;
        if (id) return id;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationData, plan, messages, pendingMessage]);

  /**
   * When that analysis was actually read — which is NOT when this campaign was built.
   *
   * ⚠️ THE PILL SAYS THIS BECAUSE BLOT WILL NOT. A build reuses a page read for up to a week and the
   * note tells Blot to say how old it is; it dropped that sentence on three consecutive live builds,
   * presenting a two-hour-old read as a fresh look. Rendered from data, it cannot be dropped.
   *
   * Only the plan knows it — `destination_check.analyzed_at` is the stored audit's own created_at,
   * stamped at build time. Null on a read this turn produced, where a bare pill reads as "just now".
   */
  const pageAuditAnalyzedAt = useMemo(() => {
    const check = plan?.plan_data?.destination_check;
    if (check?.audit_id === pageAuditId && check?.reused) return check.analyzed_at || null;
    if (Array.isArray(msgs)) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const c = msgs[i]?.metadata?.plan_data?.destination_check;
        if (c?.audit_id === pageAuditId && c?.reused) return c.analyzed_at || null;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, messages, pendingMessage, pageAuditId]);

  const hasPageAudit = Boolean(pageAuditId);
  const landingPanelOpen = activePanel === "landing";

  /**
   * Open the analysis, or close it if it is already the thing on screen.
   *
   * Toggling mirrors handleViewPlan: the pill is the only control for this panel from the chat
   * column, so pressing it again has to be the way back out. `auditId` is what puts it in the URL
   * (?panel=landing&aid=…) and what carries the report into the chat prompt, so asking "what
   * should I fix first" answers from the report on screen rather than re-reading the page.
   */
  const handleViewPageAnalysis = useCallback(() => {
    if (!pageAuditId) return;
    if (landingPanelOpen && panelData?.auditId === pageAuditId) {
      closePanel();
    } else {
      openPanel("landing", { auditId: pageAuditId });
      setPageAuditViewed(true);
    }
  }, [pageAuditId, landingPanelOpen, panelData?.auditId, openPanel, closePanel, setPageAuditViewed]);

  const handleViewPlan = useCallback(() => {
    if (!resolvedPlanId) return;
    // Drafts (Blot's plans) live in the Plan panel. Open it with the linked
    // campaign_entity_id and tab=plan so CampaignDetailContent renders the
    // plan view (URL: panel=plan&cid=…&tab=plan). Mirrors CampaignLinkCard.
    //
    // Sources for the campaign id, in order of preference:
    //   1. plan.campaign_entity_id — authoritative when usePlan has loaded
    //      and the row was created/backfilled with the link.
    //   2. message metadata — older plans (pre-Phase 1A backfill miss) may
    //      have NULL campaign_entity_id on the row, but the chat still has
    //      a CampaignLinkCard message whose metadata.campaign_entity_id is
    //      the same value. Scan most-recent-first so reruns prefer fresh
    //      entries.
    let campaignId = plan?.campaign_entity_id || null;
    if (!campaignId && Array.isArray(msgs)) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const cid = msgs[i]?.metadata?.campaign_entity_id;
        if (cid) { campaignId = cid; break; }
      }
    }
    if (!campaignId) return;
    if (draftPanelOpen && panelData?.campaignId === campaignId) {
      closePanel();
    } else {
      openPanel("campaigns", { campaignId, draftView: true });
      setPlanViewed(true);
    }
  }, [resolvedPlanId, plan, msgs, draftPanelOpen, panelData?.campaignId, openPanel, closePanel, setPlanViewed]);

  // ── Edit ledger (BLOT-EDIT-LEDGER) ──────────────────────────────────────────
  // Manual strategic edits accumulate in conversations.metadata.edit_ledger and
  // surface as a card above the composer. Re-review runs ONE Blot re-analysis
  // over all of them; Deny discards. Either clears the ledger.
  const [editLedger, setEditLedger] = useState(null);

  // Seed from the loaded conversation (survives reload) — only an active,
  // non-empty ledger; a terminal one shouldn't resurrect on reload.
  useEffect(() => {
    const led = conversationData?.conversation?.metadata?.edit_ledger;
    setEditLedger(led && led.status === "collecting" && led.entries?.length ? led : null);
  }, [conversationData]);

  // Live update when a manual edit appends (PlanBriefV5 / usePlan dispatch this).
  useEffect(() => {
    function onLedger(e) {
      const led = e?.detail?.ledger;
      if (led) setEditLedger(led.status === "collecting" && led.entries?.length ? led : null);
    }
    window.addEventListener("blot:ledger-updated", onLedger);
    return () => window.removeEventListener("blot:ledger-updated", onLedger);
  }, []);

  const clearLedgerRemote = useCallback(async (status) => {
    const cleared = clearLedger(editLedger, status);
    setEditLedger(cleared);
    if (currentId) {
      try {
        await fetch(`/api/conversations/${currentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ metadata: { edit_ledger: cleared } }),
        });
      } catch { /* non-fatal — the ledger is a convenience, not source of truth */ }
    }
    // Drop the confirmation shortly after; the next edit starts a fresh ledger.
    setTimeout(() => setEditLedger((cur) => (cur?.status === status ? null : cur)), 3500);
  }, [editLedger, currentId]);

  const onLedgerReReview = useCallback(async () => {
    const entries = editLedger?.entries || [];
    if (!entries.length) return;
    // Gate on credits FIRST. Re-review fires an LLM turn (reevaluate_plan); if the
    // user can't afford it, keep the ledger card so they can re-review once they
    // top up. Clearing it here (the old behavior) lost their accumulated edits to
    // an out-of-credits turn that never ran.
    if (!(await ensureCredits())) return;
    const list = entries.map((e) => `${e.label} ${e.from} to ${e.to}`).join(", ");
    window.dispatchEvent(
      new CustomEvent("blot:auto-send", {
        detail: {
          hidden: true,
          planId: editLedger?.plan_id || resolvedPlanId,
          text:
            `I made these edits to the plan: ${list}. Call reevaluate_plan to re-check the strategy against ` +
            "all of them, then give me your read and propose any follow-on changes.",
        },
      }),
    );
    // Await the clear so the ledger is persisted terminal (reanalyzed) before
    // this resolves. A new edit made while Blot is analyzing then reads a
    // terminal ledger server-side and starts a FRESH ledger — the edits already
    // sent for review don't reappear alongside the new one. (mergeLedger resets
    // on a terminal status.)
    await clearLedgerRemote("reanalyzed");
  }, [editLedger, resolvedPlanId, clearLedgerRemote, ensureCredits]);

  const onLedgerDeny = useCallback(() => clearLedgerRemote("denied"), [clearLedgerRemote]);

  // Undo one ledger row — restore that field to its baseline value. Routes
  // through the normal plan-edit path (updatePlan → PATCH), so the plan brief
  // reflects the revert and the server's mergeLedger drops the now-at-baseline
  // row and re-dispatches the fresh ledger. We remove the row locally first for
  // instant feedback, rolling back if the write fails.
  const onLedgerUndo = useCallback(
    async (entry) => {
      if (!entry?.field || !editLedger) return;
      const baseline = editLedger.baseline;

      // Ad count is the one row whose baseline lives in TWO places — the plan's
      // count and the actual boxes on the Ads page. Reverting only the number
      // would strand an empty ad box, so this row undoes through the ads route,
      // which drops the un-built boxes AND re-syncs the count (its own ledger
      // merge then drops or corrects this row). A box the user already built
      // into is kept — the count lands where the real ads are, not lower.
      if (entry.field === "ad_count") {
        const planIdForUndo = editLedger.plan_id || resolvedPlanId;
        const targetCount = getAdAndAngleCounts(baseline || {}).adCount;
        if (!planIdForUndo || !targetCount) return;
        const prevLedger = editLedger;
        setEditLedger((cur) => {
          const remaining = (cur?.entries || []).filter((e) => e.field !== "ad_count");
          return remaining.length ? { ...cur, entries: remaining } : null;
        });
        try {
          const res = await fetch(`/api/plans/${planIdForUndo}/ads`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ to_count: targetCount }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.error || `Undo failed (${res.status})`);
          broadcastPlanAdsUpdate(planIdForUndo, data);
          // No edit_ledger back means the count didn't actually move (every box
          // was already built into) — restore the row so it isn't lost silently.
          if (!data.edit_ledger) setEditLedger(prevLedger);
        } catch {
          setEditLedger(prevLedger); // write failed — put the row back
        }
        return;
      }

      const currentPlanData = plan?.plan_data;
      const revert = baseline && currentPlanData ? buildLedgerRevert(entry, baseline, currentPlanData) : null;
      if (!revert) return;

      const prev = editLedger;
      const remaining = (editLedger.entries || []).filter((e) => e.field !== entry.field);
      setEditLedger(remaining.length ? { ...editLedger, entries: remaining } : null);
      try {
        await updatePlan(revert.updates, revert.regenerate?.length ? { regenerate: revert.regenerate } : {});
      } catch {
        setEditLedger(prev); // write failed — put the row back
      }
    },
    [editLedger, plan, updatePlan, resolvedPlanId],
  );

  return {
    // Identity & assets
    userName, assets, uploadFile, products, activePanel,
    // Conversation state
    conversations, currentId, isConversationsLoading,
    isConversationsLoadingMore, conversationsHasMore, loadMoreConversations,
    conversationCount: conversations.length,
    hasActiveConversation, isTutorialThread, isEmptyThread, msgs, showLoading, chatImages, isLoadingOlder, isLoadingHistory,
    // Chat streaming
    streamingContent, ackContent, streamingPromptForChoice, effectiveThinkingStep,
    pipelineSteps, error, clearError, streamingPlanData, streamingPlanPending,
    scrollContainerRef: setScrollContainerEl,
    innerContentRef: setInnerContentEl,
    // Re-arm follow mode and jump to the bottom now. Anything that writes into
    // the thread WITHOUT going through handleSend (the walkthrough's task rows)
    // has to say so, or a scrolled-up reader never sees what their click did.
    followNow,
    // Plan
    plan, isPlanLoading, planError, updatePlan: handlePlanUpdate, pushToMeta, mutatePlan, latestPlanMessageId, planRevising,
    // Business profile derivations
    // Handlers
    handleSend, handleStop, handleCancelQueued, queuedMessage, handleNewChat, handleSelectConversation, handleRejectWithFollowUp,
    handleSendQuickReply, handleConfirmProductSelection, handleViewPlan, refetchMessages,
    // Plan panel state
    planViewed, hasPlan,
    // Landing-page analysis pill
    hasPageAudit, pageAuditViewed, handleViewPageAnalysis, pageAuditAnalyzedAt,
    // Edit ledger
    editLedger, onLedgerReReview, onLedgerDeny, onLedgerUndo,
    // UI state
    showLibrary, setShowLibrary, prefillText, setPrefillText,
    outOfCredits, setOutOfCredits, freeLimit, setFreeLimit, trialOver, setTrialOver, homeResetKey,
    deleteConversation: handleDeleteConversation, deleteAllConversations: handleDeleteAllConversations, updateConversationTitle,
    isLoading,
  };
}
