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
import { useEffect, useRef } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useChatOrchestration } from "./useChatOrchestration";
import { useGettingStarted } from "@/hooks/getting-started";

export default function PersistentChatPanel() {
  const o = useChatOrchestration();
  const { markItemComplete } = useGettingStarted();
  const { checklistPrefill, clearChecklistPrefill, dismissWelcome } = useWorkspace();

  // Consume checklist prefill from context (set by GettingStartedChecklist from any page)
  const pendingChecklistRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  useEffect(() => {
    if (checklistPrefill) {
      pendingChecklistRef.current = checklistPrefill.key;
      // Drop the welcome tour so the ChatInput is reachable and can receive the
      // prefill text. The tour covers the chat column, so leaving it up would
      // put the prefilled composer behind it.
      dismissWelcome();
      o.setPrefillText(checklistPrefill.prompt);
      clearChecklistPrefill();
    }
  }, [checklistPrefill, clearChecklistPrefill, o.setPrefillText, dismissWelcome]);

  useEffect(() => {
    const userMsgs = o.msgs.filter((m) => m.role === "user").length;
    if (pendingChecklistRef.current && userMsgs > prevMsgCountRef.current) {
      markItemComplete(pendingChecklistRef.current);
      pendingChecklistRef.current = null;
    }
    prevMsgCountRef.current = userMsgs;
  }, [o.msgs, markItemComplete]);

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
        {!o.hasActiveConversation ? (
          <IdleView
            key={`idle-${o.homeResetKey}`}
            userName={o.userName}
            prefillText={o.prefillText}
            onPrefillConsumed={() => o.setPrefillText(null)}
            assets={o.assets}
            products={o.products}
            isLoading={o.isLoading}
            onAbort={o.handleStop}
            onSubmit={o.handleSend}
            onUploadFile={o.uploadFile}
            onSelectPrompt={(text) => o.setPrefillText(text)}
            showSuggestivePrompts={!o.plan}
            compact={!!o.plan}
          />
        ) : (
          <ChatView o={o} />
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

function ChatView({ o }) {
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
          <EditLedgerCard
            ledger={o.editLedger}
            onReReview={o.onLedgerReReview}
            onDeny={o.onLedgerDeny}
            onUndo={o.onLedgerUndo}
            busy={o.isLoading}
          />
          <ChatInput
            conversationId={o.currentId}
            onSubmit={o.handleSend}
            onAbort={o.handleStop}
            assets={o.assets}
            products={o.products}
            isLoading={o.isLoading}
            onUploadFile={o.uploadFile}
            compact={!!o.plan}
            prefillText={o.prefillText}
            onPrefillConsumed={() => o.setPrefillText(null)}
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
    <div key={`active-${o.homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden relative">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <ActiveView
          footer={footer}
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
