"use client";

import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import ViewPlanPill from "@/components/features/chat/ViewPlanPill";
import EditLedgerCard from "@/components/features/chat/EditLedgerCard";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import OutOfCreditsModal from "@/components/features/billing/OutOfCreditsModal";
import FreeLimitModal from "@/components/features/billing/FreeLimitModal";
import { useEffect, useRef } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useChatOrchestration } from "./useChatOrchestration";
import { useGettingStarted } from "@/hooks/getting-started";
import ChatContextChip from "@/app/(platform)/ChatContextChip";

export default function PersistentChatPanel() {
  const o = useChatOrchestration();
  const { markItemComplete, isLoading: isChecklistLoading } = useGettingStarted();
  const { checklistPrefill, clearChecklistPrefill } = useWorkspace();

  // Consume checklist prefill from context (set by GettingStartedChecklist from any page)
  const pendingChecklistRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  useEffect(() => {
    if (checklistPrefill) {
      pendingChecklistRef.current = checklistPrefill.key;
      // Dismiss the welcome view so the ChatInput is mounted and can receive
      // the prefill text. Otherwise the prefill silently no-ops.
      o.setWelcomeFlow(false);
      o.setPrefillText(checklistPrefill.prompt);
      clearChecklistPrefill();
    }
  }, [checklistPrefill, clearChecklistPrefill, o.setPrefillText, o.setWelcomeFlow]);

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
      {/* Chat-scope chip — which conversation this column is bound to. Floats
          over the top as an overlay so messages scroll clean to the top edge
          behind it. pointer-events-none lets clicks reach the messages under
          it; self-hides when there's no scope. */}
      <div className="absolute top-2 inset-x-0 z-10 flex justify-center pointer-events-none empty:hidden">
        <ChatContextChip />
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
            onDismissWelcome={() => o.setWelcomeFlow(false)}
            showSuggestivePrompts={!o.plan}
            compact={!!o.plan}
            welcomeFlow={o.welcomeFlow}
            checklistLoading={isChecklistLoading}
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
      <FreeLimitModal
        isOpen={o.freeLimit.open}
        limit={o.freeLimit.limit}
        onClose={() => o.setFreeLimit({ open: false, limit: null })}
      />
    </div>
  );
}

function ChatView({ o }) {
  const overlayRef = useRef(null);

  // The input region is rendered inside ActiveView's scroll container as a
  // sticky-bottom element so the conversation scrolls natively even when the
  // cursor is over the input or its image row.
  const footer = (
    <div ref={overlayRef} className="sticky bottom-0 z-20">
      {/* View Plan floats as an overlay directly above the composer (over the
          messages) instead of occupying a paper row, so the conversation runs
          all the way down to the top of the input. Only the pill is clickable;
          the rest lets messages through. */}
      {o.hasPlan && (
        <div className="absolute bottom-full inset-x-0 px-4 pb-2 pointer-events-none">
          <div className="max-w-2xl mx-auto flex justify-end">
            <div className="pointer-events-auto">
              <ViewPlanPill onClick={o.handleViewPlan} viewed={o.planViewed} />
            </div>
          </div>
        </div>
      )}
      {/* px-4 matches the message list's gutter (ActiveView) so the composer
          and the messages share the same inset from the chat card's border,
          and the composer's animated border ring clears the scroll container's
          right-side scrollbar + overflow-x-hidden clip when a panel narrows
          the chat column. */}
      <div className="relative px-4 pt-2 pb-3 bg-paper">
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
          thinkingContent={o.thinkingContent}
          pipelineSteps={o.pipelineSteps}
          conversationId={o.currentId}
          scrollContainerRef={o.scrollContainerRef}
          innerContentRef={o.innerContentRef}
          onRefetchMessages={o.refetchMessages}
          onRejectWithFollowUp={o.handleRejectWithFollowUp}
          onSendMessage={o.handleSendQuickReply}
          onProductSelectionConfirm={o.handleConfirmProductSelection}
          hasAudienceTypeSelected={o.hasAudienceTypeSelected}
          hasProductImagesSelected={o.hasProductImagesSelected}
          productImagesSelectionStatus={o.productImagesSelectionStatus}
          optimisticProductImagesResolved={o.optimisticProductImagesResolved}
          hasBudgetAndObjective={o.hasBudgetAndObjective}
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
