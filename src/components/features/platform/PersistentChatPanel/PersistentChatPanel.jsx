"use client";

import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import ViewPlanPill from "@/components/features/chat/ViewPlanPill";
import ViewPageAnalysisPill from "@/components/features/chat/ViewPageAnalysisPill";
import EditLedgerCard from "@/components/features/chat/EditLedgerCard";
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
 * on.
 *
 * ⚠️ AN OVERLAY, NOT A PLACEHOLDER. This started as placeholder text and it was
 * too quiet: the model picker and the send arrow still looked pressable, so the
 * only signal that nothing would happen was a line of grey. Passing `lockLabel`
 * is what turns ChatInput's `disabled` into an explained lock — see
 * ChatInputLockOverlay.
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
   * ⚠️ THE TUTORIAL ENDS ON A CLICK IN THE COMPOSER, NOT ON THE LAST STEP
   * TICKING. `unlock` is a real step whose only action is this, so the gate comes
   * off where the owner is about to start typing instead of while they are
   * looking at a panel. Marking it done empties the step list, which is what
   * completes the tutorial and fires the celebration.
   */
  const readyToUnlock = tutorialActive && stepId === "unlock";

  /**
   * ⚠️ IT SHUTS WHATEVER PANEL IS OPEN, BECAUSE THE ENDING NEEDS THE WHOLE
   * WIDTH. The last steps send the owner into Integrations and Campaigns, so
   * they almost always arrive here with a panel taking three fifths of the
   * screen — and the celebration, the outro and the three things to try first
   * would land in the narrow column left over. Closing is also the honest
   * gesture: the walkthrough is over, so the thing it was pointing at goes away.
   *
   * ⚠️ ONLY WHEN ONE IS ACTUALLY OPEN. closePanel records a place in the trail,
   * so calling it on an already-closed panel puts a duplicate step in Back.
   */
  const handleUnlock = useCallback(() => {
    if (activePanel) closePanel();
    markDone("unlock");
  }, [activePanel, closePanel, markDone]);

  /**
   * ⚠️ THE COMPOSER IS LOCKED BY THE TUTORIAL, NOT BY THE THREAD. Someone whose
   * walkthrough is unfinished cannot type anywhere, because there is nowhere
   * else to be — New chat and History are refused upstream and the URL is
   * steered back. Gating on "is this the tutorial thread" instead would leave a
   * typeable composer on any stale /home/<id> a browser had remembered.
   */
  const composerLocked = tutorialActive;

  /**
   * Hold the whole chat column until the walkthrough can actually be drawn.
   *
   * ⚠️ THE SECOND CLAUSE IS THE NAVIGATION, AND IT IS THE HALF THE CONTEXT CANNOT
   * SEE. `settling` ends the moment the tutorial has a conversation id, but the
   * owner is not IN that thread yet — useTutorialConversation is still steering
   * the router there. Without this, the gap between "id exists" and "URL agrees"
   * paints the empty thread that used to sit between the composer and the
   * walkthrough. Only `currentId` knows, and only this component has it.
   *
   * ⚠️ IT NEVER TRAPS ANYONE. Both clauses need a live tutorial (or, for the
   * fetch, a hint that one fetch always resolves), so a finished account, a
   * failed request and an impersonated visit all fall straight through to the
   * ordinary product.
   */
  const holdForTutorial =
    tutorialSettling || (tutorialActive && Boolean(tutorialConvId) && o.currentId !== tutorialConvId);

  /**
   * ⚠️ TWO SOURCES, BECAUSE THE ROW'S FLAG ARRIVES A BEAT LATE. The durable
   * answer is `metadata.welcome_tutorial` on the conversation, which is what
   * keeps this true forever — the owner comes back to the thread long after the
   * tutorial is finished. But `conversationData` is an SWR read, so on the frame
   * the tutorial navigates into its own thread the flag is not there yet, and
   * the transcript would pop in a moment after the chat. The tutorial's own
   * pointer covers exactly that window and nothing else.
   */
  const isTutorialThread = o.isTutorialThread || (!!tutorialConvId && tutorialConvId === o.currentId);

  /**
   * The "copy an ad" task, ticked by the thing it describes actually happening.
   *
   * ⚠️ A REFERENCE IMAGE IN THE SEND IS THE SIGNAL, AND IT IS THE ONLY HONEST
   * ONE AVAILABLE HERE. `isReference` is set by the composer for an ad dragged
   * or copied out of Ad templates or Competitor ads (see buildProductImages) and
   * for nothing else, so it means exactly "they brought me an ad to work from".
   * Watching for a generated image instead would tick this for any creative at
   * all, including the third-ranked way we just told them was the worst one.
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
   * ⚠️ FILLING THE COMPOSER TICKS NOTHING, AND NEITHER DOES SENDING. A suggested
   * prompt is a question asked, not work done — "analyze a campaign" is finished
   * by an analysis existing, which the Plan tab stamps, not by the request going
   * out. An earlier version armed the task here and stamped it on the next send,
   * which checked the box before Blot had answered.
   */
  const fillComposer = useCallback((text) => setPrefillText(text), [setPrefillText]);

  /**
   * Greeting and composer, rather than a conversation.
   *
   * ⚠️ AN OPEN BUT EMPTY THREAD COMES HERE TOO, AND THAT IS THE SECOND CLAUSE.
   * A conversation exists from the moment its row is minted, so a first turn
   * that never lands — a refused turn, a dropped connection, a tab closed
   * mid-send — leaves one that is open and says nothing. The active view's
   * answer to that was a composer pinned to the bottom of a black column with
   * no explanation above it. The idle view is the same composer with the
   * greeting back, which is where somebody who has not said anything yet
   * belongs. See `isEmptyThread`, which only fires on a real server answer of
   * zero, never on a read still in flight.
   *
   * ⚠️ NEVER THE TUTORIAL'S OWN THREAD. It is empty by design — the whole
   * walkthrough is derived rather than written to chat_messages — so sending it
   * here would throw the script away and leave a locked composer with nothing
   * left to read above it.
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
        {/* ⚠️ AHEAD OF BOTH VIEWS, BECAUSE EITHER ONE IS A LIE RIGHT NOW. Idle
            offers a composer and suggested prompts to somebody who is about to be
            locked; Active shows an empty thread whose contents are still being
            derived. See holdForTutorial. */}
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
            /* ⚠️ THE KEY BELONGS ON THIS ELEMENT, NOT ON THE DIV INSIDE IT.
               AnimatePresence identifies its children by key and this one had
               none, so the swap between the idle view and the conversation was
               being matched on position rather than identity — which is how a
               `mode="wait"` handoff drops a frame with neither side on screen. */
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
   * ⚠️ PICKING A WALKTHROUGH TASK WRITES A MESSAGE, AND THIS IS WHAT SHOWS IT.
   * Blot's answer to a choice is a real row in the thread now, so it lands at the
   * BOTTOM of the conversation instead of at the top of it — but the write happens
   * in TutorialContext, several trees away from the SWR key that holds the message
   * list. The event is how the two meet. Same shape as `blot:products-saved`.
   */
  /**
   * ⚠️ AND THE VIEW HAS TO FOLLOW IT DOWN. The dock is docked to the composer,
   * so it is on screen whether or not the bottom of the conversation is — and a
   * reader scrolled up to look at something earlier is exactly who presses it.
   * Follow mode had turned itself off by then, so the indicator and the answer
   * both grew the transcript somewhere they could not see, and the row ticking
   * was the only evidence anything had happened. Owner's report 2026-09-10.
   *
   * Two moments, because there are two height changes: `blot:tutorial-speaking`
   * at the click (the thinking row) and `blot:tutorial-choice` when the write
   * comes back (the answer). Arming at the first is what makes the second
   * scroll on its own — see useHomeScroll — but the explicit jump on both keeps
   * it honest if the reader scrolls again in between.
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
          and the messages share the same inset from the chat card's border,
          and the composer's animated border ring clears the scroll container's
          right-side scrollbar + overflow-x-hidden clip when a panel narrows
          the chat column. */}
      {/* ⚠️ bg-sand, MATCHING THE CHAT COLUMN IN WorkspaceShell. The chat has no
          card of its own any more — it is the page ground — so this fill has to
          be that same ground, and it has to stay opaque or the conversation
          scrolls visibly behind the composer. */}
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
          {/* ⚠️ THE SAME SLOT THE EDIT LEDGER USES, AND ONLY ONE OF THESE IS EVER
              UP. The jobs card runs during the tutorial; the ledger needs a plan,
              which needs a finished tutorial. Sharing the slot is what keeps the
              composer from being pushed down by a stack of unrelated boxes.
              The task dock is NOT here — it goes inside ChatInput, below the
              thumbnail row. See its `aboveInput` prop. */}
          {isTutorialThread && <TutorialJobsCard />}
          <EditLedgerCard
            ledger={o.editLedger}
            onReReview={o.onLedgerReReview}
            onDeny={o.onLedgerDeny}
            onUndo={o.onLedgerUndo}
            busy={o.isLoading}
          />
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
            // Below the thumbnail row, hard against the box they type into —
            // stacked above ChatInput it landed above the images and read as a
            // third unrelated band. See ChatInput's `aboveInput`.
            aboveInput={
              isTutorialThread && !composerLocked
                ? <TutorialTasksDock />
                : null
            }
            // View Draft rides the image row above the composer so the pill and
            // the draft thumbnails share one line instead of stacking.
            //
            // ⚠️ THE DRAFT COMES FIRST AND THE ANALYSIS SECOND, AND THAT ORDER IS THE POINT.
            // The campaign is what the owner asked for; the page read is what Blot noticed on the
            // way. Reversed, the row opens by drawing them away from the thing they came for.
            // Both are conditional and independent — a page analyzed in chat with no campaign
            // built shows only the second, which is correct.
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
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden relative">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <ActiveView
          footer={footer}
          /* ⚠️ ABOVE THE MESSAGES, IN THE SAME SCROLL CONTAINER, WHICH IS WHY
             THIS IS A PROP AND NOT AN OVERLAY. The tutorial's scripted half is
             derived from progress rather than stored as messages, so it has no
             rows to interleave — it is simply what the thread opens with, and
             Blot's first real reply lands underneath it. Renders nothing on an
             account that never had a tutorial. */
          prelude={isTutorialThread ? <TutorialTranscript /> : null}
          /* ⚠️ UNDER THE MESSAGES, BECAUSE THAT IS WHERE THE ANSWER WILL LAND.
             Picking a suggestion or pressing Complete writes a real row, and for
             the second before it arrives the chat showed nothing — so the press
             read as having missed. See TutorialSayingRow. */
          coda={isTutorialThread ? <TutorialSayingRow /> : null}
          messages={o.msgs}
          isLoading={o.showLoading}
          isLoadingHistory={o.isLoadingHistory}
          isLoadingOlder={o.isLoadingOlder}
          streamingContent={o.streamingContent}
          ackContent={o.ackContent}
          streamingPromptForChoice={o.streamingPromptForChoice}
          thinkingStep={o.effectiveThinkingStep}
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
          chatImages={o.chatImages}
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
