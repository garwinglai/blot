"use client";

import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import { PlanningPill } from "@/components/features/chat/PlanningPill";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import OutOfCreditsModal from "@/components/features/billing/OutOfCreditsModal";
import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useChatOrchestration } from "./useChatOrchestration";
import { useGettingStarted } from "@/hooks/getting-started";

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
            onStartPlanning={o.handleStartPlanning}
            isPlanning={!!o.workingDraft}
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
    </div>
  );
}

function ChatView({ o }) {
  // Measure the sticky input region (PlanningPill + ChatInput). PlanningPill's
  // IntersectionObserver uses this height to know when its resume-target message
  // is hidden behind the input pinned at the bottom of the viewport.
  const overlayRef = useRef(null);
  const [overlayHeight, setOverlayHeight] = useState(0);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setOverlayHeight(entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The input region is rendered inside ActiveView's scroll container as a
  // sticky-bottom element so the conversation scrolls natively even when the
  // cursor is over the input or its image row.
  const footer = (
    <div ref={overlayRef} className="sticky bottom-0 z-20">
      {/* Fade so chat messages dissolve into the input area as they scroll
          behind it, instead of clipping at a hard edge above the bg-paper block. */}
      <div className="pointer-events-none absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent" />
      <div className="px-6 pt-2 pb-3 bg-paper">
        {o.error && (
          <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
            <p>{o.error}</p>
            <button type="button" onClick={o.clearError} className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors" aria-label="Dismiss error">
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="max-w-2xl mx-auto">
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
            onStartPlanning={o.handleStartPlanning}
            isPlanning={!!o.workingDraft}
            planningPill={
              <PlanningPill
                conversationId={o.currentId}
                workingDraft={o.workingDraft}
                workingDraftInputs={o.workingDraftInputs}
                messages={o.msgs}
                industryLabel={o.industryLabel}
                onCancel={o.handlePlanCancel}
                onViewPlan={o.hasPlan ? o.handleViewPlan : null}
                overlayHeight={overlayHeight}
              />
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
          onStartPlanning={o.handleStartPlanning}
          isPlanning={!!o.workingDraft}
        />
      </div>
    </div>
  );
}
