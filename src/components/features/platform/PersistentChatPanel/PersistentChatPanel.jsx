"use client";

import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import { ActiveCardPill } from "@/components/features/chat/ActiveCardPill";
import { PlanningPill } from "@/components/features/chat/PlanningPill";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeFooter from "@/components/features/home/HomeFooter";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import UsageCapModal from "@/components/features/home/UsageCapModal";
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

  const footerProps = {
    conversations: o.conversations,
    onToggleLibrary: () => o.setShowLibrary(true),
  };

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
            {...footerProps}
          />
        ) : (
          <ChatView o={o} footerProps={footerProps} />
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
      />
      <UsageCapModal
        isOpen={o.usageCapModal.open}
        onClose={() => o.setUsageCapModal({ open: false, used: 0, cap: 0 })}
        used={o.usageCapModal.used}
        cap={o.usageCapModal.cap}
      />
    </div>
  );
}

function ChatView({ o, footerProps }) {
  return (
    <div key={`active-${o.homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden relative">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <ActiveView
          messages={o.msgs}
          isLoading={o.showLoading}
          streamingContent={o.streamingContent}
          ackContent={o.ackContent}
          streamingPromptForChoice={o.streamingPromptForChoice}
          thinkingStep={o.effectiveThinkingStep}
          thinkingContent={o.thinkingContent}
          pipelineSteps={o.pipelineSteps}
          conversationId={o.currentId}
          messagesEndRef={o.messagesEndRef}
          scrollContainerRef={o.scrollContainerRef}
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

      <div className="absolute bottom-0 left-0 right-0 z-20">
        <div className="px-6 pt-2">
          {o.error && (
            <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
              <p>{o.error}</p>
              <button type="button" onClick={o.clearError} className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors" aria-label="Dismiss error">
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          )}
          <div className="max-w-2xl mx-auto">
            <PlanningPill
              workingDraft={o.workingDraft}
              onResume={o.handlePlanResume}
              onCancel={o.handlePlanCancel}
            />
            <ActiveCardPill messages={o.msgs} scrollContainerRef={o.scrollContainerRef} workingDraftInputs={o.workingDraftInputs} />
            <ChatInput
              conversationId={o.currentId}
              onSubmit={o.handleSend}
              onAbort={o.handleStop}
              queuedMessage={o.queuedMessage}
              onCancelQueued={o.handleCancelQueued}
              assets={o.assets}
              products={o.products}
              isLoading={o.isLoading}
              onUploadFile={o.uploadFile}
              compact={!!o.plan}
              prefillText={o.prefillText}
              onPrefillConsumed={() => o.setPrefillText(null)}
              onStartPlanning={o.handleStartPlanning}
              isPlanning={!!o.workingDraft}
            />
          </div>
        </div>
        <div className="bg-paper px-6 pt-3 pb-1">
          <div className="max-w-2xl mx-auto">
            <HomeFooter
              hasActiveConversation
              showSuggestivePrompts={false}
              {...footerProps}
              onNewChat={o.handleNewChat}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
