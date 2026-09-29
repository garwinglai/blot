"use client";

import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import ViewPlanPill from "@/components/features/chat/ViewPlanPill";
import ViewPageAnalysisPill from "@/components/features/chat/ViewPageAnalysisPill";
import EditLedgerCard from "@/components/features/chat/EditLedgerCard";
import { PickComposer } from "@/components/features/chat/PickPanel";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import OutOfCreditsModal from "@/components/features/billing/OutOfCreditsModal";
import FreeLimitModal from "@/components/features/billing/FreeLimitModal";
import TrialOverModal from "@/components/features/billing/TrialOverModal";
import { TutorialTranscript, TutorialJobsCard, TutorialTasksDock, TutorialLoading, TutorialSayingRow } from "@/components/features/tutorial";
import { useCallback, useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useChatOrchestration } from "./useChatOrchestration";

/**
 * What the composer's lock overlay says while the welcome tutorial has the gate
 * on. Passing `lockLabel` is what turns ChatInput's `disabled` into an explained
 * lock, see ChatInputLockOverlay.
 */
const LOCKED_LABEL = "Complete Tutorial to Unlock Chat";
// The last step, where the lock becomes the button that opens the product.
const UNLOCK_LABEL = "Click to unlock chat";

export default function PersistentChatPanel() {
  const o = useChatOrchestration();
  // Pulled out of `o` so the two callbacks below can depend on the functions
  // themselves rather than on the whole orchestration object, which is a new
  // identity every render.
  const { handleSend: sendMessage, setPrefillText } = o;
  const {
    active: tutorialActive, settling: tutorialSettling, markTask, markDone, stepId,
    conversationId: tutorialConvId,
  } = useTutorial();
  const { activePanel, closePanel } = useWorkspace();

  /**
   * The tutorial ends on a click in the composer. `unlock` is a real step whose
   * only action is this, and marking it done empties the step list, which
   * completes the tutorial and fires the celebration.
   */
  const readyToUnlock = tutorialActive && stepId === "unlock";

  /**
   * Unlocking shuts any open panel, so the celebration and outro get the full
   * width.
   *
   * ⚠️ Only when one is actually open. closePanel records a place in the trail,
   * so calling it on an already-closed panel puts a duplicate step in Back.
   */
  const handleUnlock = useCallback(() => {
    if (activePanel) closePanel();
    markDone("unlock");
  }, [activePanel, closePanel, markDone]);

  /**
   * ⚠️ The composer is locked by the tutorial, not by the thread. Gating on "is
   * this the tutorial thread" would leave a typeable composer on any stale
   * /home/<id> a browser remembered.
   */
  const composerLocked = tutorialActive;

  /**
   * Hold the whole chat column until the walkthrough can actually be drawn.
   *
   * ⚠️ The second clause covers navigation. `settling` ends once the tutorial has
   * a conversation id, but useTutorialConversation may still be steering the
   * router there, and only this component has `currentId` to tell.
   *
   * It never traps anyone: the second clause needs a live tutorial, and
   * `settling` ends on a real answer or its time ceiling, so a finished account,
   * a failed request and an impersonated visit fall through.
   */
  const holdForTutorial =
    tutorialSettling || (tutorialActive && Boolean(tutorialConvId) && o.currentId !== tutorialConvId);

  /**
   * Two sources, because the row's flag arrives a beat late. The durable answer is
   * `metadata.welcome_tutorial` on the conversation, but that is an SWR read, so
   * the tutorial's own pointer covers the first frame after navigating in.
   */
  const isTutorialThread = o.isTutorialThread || (!!tutorialConvId && tutorialConvId === o.currentId);

  /**
   * The "copy an ad" task, ticked by the thing it describes actually happening.
   *
   * A reference image in the send is the signal. The composer sets `isReference`
   * only for an ad brought in from Ad templates or Competitor ads (see
   * buildProductImages), while a generated image would tick it for any creative.
   */
  const handleSend = useCallback(
    (...args) => {
      const images = args[5];
      if (Array.isArray(images) && images.some((i) => i?.isReference)) markTask("ad_copied");
      return sendMessage(...args);
    },
    [sendMessage, markTask],
  );

  /**
   * ⚠️ Filling the composer ticks nothing, and neither does sending. A suggested
   * prompt is a question asked, not work done: "analyze a campaign" is finished
   * by an analysis existing, which the Plan tab stamps.
   */
  const fillComposer = useCallback((text) => setPrefillText(text), [setPrefillText]);

  /**
   * Greeting and composer, rather than a conversation.
   *
   * An open but empty thread comes here too. A conversation exists from the
   * moment its row is minted, so a first turn that never lands leaves an empty
   * thread, and the greeting fits it better. `isEmptyThread` only fires on a real
   * server answer of zero, never on a read still in flight.
   *
   * ⚠️ Never the tutorial's own thread. It is empty by design (the walkthrough is
   * derived, not written to chat_messages), so the idle view would hide the script.
   */
  const showIdle = !o.hasActiveConversation || (o.isEmptyThread && !isTutorialThread);

  return (
    <div className="h-full flex flex-col overflow-hidden relative">
      {/* Soft separator at the top — mirror of the composer's. Only as wide as
          the input (max-w-2xl), fading out toward both edges, cast downward over
          messages as they scroll under the top edge. */}
      <div className="pointer-events-none absolute top-0 inset-x-0 px-4 z-10">
        <div
          className="max-w-2xl mx-auto h-3"
          style={{
            background:
              "radial-gradient(ellipse 72% 100% at 50% 0%, rgba(15,23,42,0.14), transparent 72%)",
          }}
        />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {/* ⚠️ Ahead of both views, because neither is true yet while the
            walkthrough is being set up. See holdForTutorial. */}
        {holdForTutorial ? (
          <TutorialLoading key="tutorial-loading" />
        ) : showIdle ? (
          <IdleView
            key={`idle-${o.homeResetKey}`}
            userName={o.userName}
            prefillText={o.prefillText}
            onPrefillConsumed={() => o.setPrefillText(null)}
            assets={o.assets}
            products={o.products}
            isLoading={o.isLoading}
            onAbort={o.handleStop}
            onSubmit={handleSend}
            onUploadFile={o.uploadFile}
            onSelectPrompt={(text) => o.setPrefillText(text)}
            showSuggestivePrompts={!o.plan}
            compact={!!o.plan}
            disabled={composerLocked}
            lockLabel={composerLocked ? (readyToUnlock ? UNLOCK_LABEL : LOCKED_LABEL) : null}
            onUnlock={readyToUnlock ? handleUnlock : null}
          />
        ) : (
          <ChatView
            /* ⚠️ The key belongs on this element. AnimatePresence identifies its
               children by key, and matching on position drops a frame with
               neither side on screen during the `mode="wait"` handoff. */
            key={`active-${o.homeResetKey}`}
            o={o}
            onSend={handleSend}
            composerLocked={composerLocked}
            readyToUnlock={readyToUnlock}
            onUnlock={handleUnlock}
            isTutorialThread={isTutorialThread}
            onFillComposer={fillComposer}
          />
        )}
      </AnimatePresence>

      <HomeChatLibrary
        isOpen={o.showLibrary}
        onClose={() => o.setShowLibrary(false)}
        conversations={o.conversations}
        activeConversationId={o.currentId}
        onSelect={o.handleSelectConversation}
        onDelete={o.deleteConversation}
        onDeleteAll={o.deleteAllConversations}
        onUpdateTitle={o.updateConversationTitle}
        isLoading={o.isConversationsLoading}
        isLoadingMore={o.isConversationsLoadingMore}
        hasMore={o.conversationsHasMore}
        onLoadMore={o.loadMoreConversations}
      />
      <OutOfCreditsModal
        isOpen={o.outOfCredits.open}
        plan={o.outOfCredits.plan}
        heldBack={o.outOfCredits.heldBack}
        purchasedDollars={o.outOfCredits.purchasedDollars}
        onClose={() => o.setOutOfCredits({ open: false, plan: "free" })}
      />
      <TrialOverModal
        isOpen={o.trialOver.open}
        onClose={() => o.setTrialOver({ open: false, plan: "free" })}
      />

      <FreeLimitModal
        isOpen={o.freeLimit.open}
        limit={o.freeLimit.limit}
        onClose={() => o.setFreeLimit({ open: false, limit: null })}
      />
    </div>
  );
}

function ChatView({ o, onSend, composerLocked, readyToUnlock, onUnlock, isTutorialThread, onFillComposer }) {
  /**
   * ⚠️ Picking a walkthrough task writes a real message row, but the write happens
   * in TutorialContext, far from the SWR key holding the message list. The event
   * is how the two meet. Same shape as `blot:products-saved`.
   *
   * The view also follows it down, since the task dock is on screen even when the
   * reader has scrolled up. Two height changes: `blot:tutorial-speaking` at the
   * click (the thinking row) and `blot:tutorial-choice` when the write returns.
   * Arming at the first makes the second scroll (see useHomeScroll), and jumping
   * on both covers a scroll in between.
   */
  const refetch = o.refetchMessages;
  const followNow = o.followNow;
  useEffect(() => {
    if (!isTutorialThread) return undefined;
    const onSpeaking = () => followNow?.();
    const onChoice = () => { followNow?.(); refetch?.(); };
    window.addEventListener("blot:tutorial-speaking", onSpeaking);
    window.addEventListener("blot:tutorial-choice", onChoice);
    return () => {
      window.removeEventListener("blot:tutorial-speaking", onSpeaking);
      window.removeEventListener("blot:tutorial-choice", onChoice);
    };
  }, [isTutorialThread, refetch, followNow]);

  // The input region is rendered inside ActiveView's scroll container as a
  // sticky-bottom element so the conversation scrolls natively even when the
  // cursor is over the input or its image row.
  const footer = (
    <div className="sticky bottom-0 z-20">
      {/* px-4 matches the message list's gutter (ActiveView) so the composer
          and the messages share the same inset, and the composer's animated
          border ring clears the scroll container's right-side scrollbar +
          overflow-x-hidden clip when a panel narrows the chat column. */}
      {/* ⚠️ bg-sand, matching the chat column in WorkspaceShell. It must stay
          opaque or the conversation scrolls visibly behind the composer. */}
      <div className="relative px-4 pt-2 pb-3 bg-sand">
        {/* Soft separator above the composer — a shadow only as wide as the
            input (max-w-2xl), fading out toward both the left and right edges
            instead of a full-width line. Matters most when the panel closes and
            the chat goes full-width. */}
        <div className="pointer-events-none absolute bottom-full inset-x-0 px-4">
          <div
            className="max-w-2xl mx-auto h-3"
            style={{
              background:
                "radial-gradient(ellipse 72% 100% at 50% 100%, rgba(15,23,42,0.14), transparent 72%)",
            }}
          />
        </div>
        {o.error && (
          <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
            <p>{o.error}</p>
            <button type="button" onClick={o.clearError} className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors" aria-label="Dismiss error">
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="max-w-2xl mx-auto">
          {/* The jobs card shares the edit ledger's slot, and only one is ever up:
              the jobs card runs during the tutorial, and the ledger needs a plan,
              which needs a finished tutorial. The task dock goes inside ChatInput
              instead, see its `aboveInput` prop. */}
          {isTutorialThread && <TutorialJobsCard />}
          <EditLedgerCard
            ledger={o.editLedger}
            onReReview={o.onLedgerReReview}
            onDeny={o.onLedgerDeny}
            onUndo={o.onLedgerUndo}
            busy={o.isLoading}
          />
          {/* While Blot waits on a pick, the composer is that pick's checklist. */}
          <PickComposer messages={o.msgs} busy={o.showLoading} locked={composerLocked} onSend={o.handleSendQuickReply}>
          <ChatInput
            conversationId={o.currentId}
            onSubmit={onSend}
            onAbort={o.handleStop}
            assets={o.assets}
            products={o.products}
            isLoading={o.isLoading}
            disabled={composerLocked}
            lockLabel={composerLocked ? (readyToUnlock ? UNLOCK_LABEL : LOCKED_LABEL) : null}
            onUnlock={readyToUnlock ? onUnlock : null}
            onUploadFile={o.uploadFile}
            compact={!!o.plan}
            prefillText={o.prefillText}
            onPrefillConsumed={() => o.setPrefillText(null)}
            // Below the thumbnail row, hard against the box they type into.
            // See ChatInput's `aboveInput`.
            aboveInput={
              isTutorialThread && !composerLocked
                ? <TutorialTasksDock />
                : null
            }
            // View Draft rides the image row above the composer so the pill and
            // the draft thumbnails share one line instead of stacking.
            //
            // The draft comes first and the analysis second: the campaign is what the owner
            // asked for, and the page read is what Blot noticed on the way. Both are
            // conditional and independent.
            composerPills={
              o.hasPlan || o.hasPageAudit ? (
                <>
                  {o.hasPlan && (
                    <ViewPlanPill onClick={o.handleViewPlan} viewed={o.planViewed} />
                  )}
                  {o.hasPageAudit && (
                    <ViewPageAnalysisPill
                      onClick={o.handleViewPageAnalysis}
                      viewed={o.pageAuditViewed}
                      analyzedAt={o.pageAuditAnalyzedAt}
                    />
                  )}
                </>
              ) : null
            }
          />
          </PickComposer>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden relative">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <ActiveView
          footer={footer}
          /* Above the messages, in the same scroll container, so it is a prop and
             not an overlay. The tutorial's scripted half is derived from progress
             rather than stored as messages, so the thread opens with it and
             Blot's first real reply lands underneath. */
          prelude={isTutorialThread ? <TutorialTranscript /> : null}
          /* Under the messages, where the answer to a pressed suggestion will
             land, so the press shows something right away. See TutorialSayingRow. */
          coda={isTutorialThread ? <TutorialSayingRow /> : null}
          messages={o.msgs}
          isLoading={o.showLoading}
          isLoadingHistory={o.isLoadingHistory}
          isLoadingOlder={o.isLoadingOlder}
          streamingContent={o.streamingContent}
          ackContent={o.ackContent}
          streamingPromptForChoice={o.streamingPromptForChoice}
          thinkingStep={o.effectiveThinkingStep}
          thinkingHeadline={o.thinkingHeadline}
          pipelineSteps={o.pipelineSteps}
          conversationId={o.currentId}
          scrollContainerRef={o.scrollContainerRef}
          innerContentRef={o.innerContentRef}
          onRefetchMessages={o.refetchMessages}
          onRejectWithFollowUp={o.handleRejectWithFollowUp}
          onSendMessage={o.handleSendQuickReply}
          onProductSelectionConfirm={o.handleConfirmProductSelection}
          onViewPlan={o.handleViewPlan}
          streamingPlanData={o.streamingPlanData}
          streamingPlanPending={o.streamingPlanPending}
          onUploadFile={o.uploadFile}
          onNewChat={o.handleNewChat}
          latestPlanMessageId={o.latestPlanMessageId}
          planRevising={o.planRevising}
          planViewed={o.planViewed}
          onPlanEditApply={o.updatePlan}
          currentPlan={o.plan}
          products={o.products}
          assets={o.assets}
        />
      </div>
    </div>
  );
}
