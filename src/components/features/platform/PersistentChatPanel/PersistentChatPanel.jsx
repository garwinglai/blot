"use client";

import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput } from "@/components/features/chat";
import IdleView from "@/components/features/home/IdleView";
import ActiveView from "@/components/features/home/ActiveView";
import HomeFooter from "@/components/features/home/HomeFooter";
import PlanBriefView from "@/components/features/home/PlanBriefView";
import HomeChatLibrary from "@/components/features/home/HomeChatLibrary";
import UsageCapModal from "@/components/features/home/UsageCapModal";
import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useChatOrchestration } from "./useChatOrchestration";
import { useGettingStarted } from "@/hooks/getting-started";

export default function PersistentChatPanel() {
  const o = useChatOrchestration();
  const { markItemComplete } = useGettingStarted();
  const { checklistPrefill, clearChecklistPrefill } = useWorkspace();

  // Consume checklist prefill from context (set by GettingStartedChecklist from any page)
  const pendingChecklistRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  useEffect(() => {
    if (checklistPrefill) {
      pendingChecklistRef.current = checklistPrefill.key;
      o.setPrefillText(checklistPrefill.prompt);
      clearChecklistPrefill();
    }
  }, [checklistPrefill, clearChecklistPrefill, o.setPrefillText]);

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
    <div className="h-full flex flex-col bg-paper rounded-2xl overflow-hidden relative">
      <AnimatePresence mode="wait" initial={false}>
        {!o.hasActiveConversation ? (
          <IdleView
            key={`idle-${o.homeResetKey}`}
            userName={o.userName}
            prefillText={o.prefillText}
            onPrefillConsumed={() => o.setPrefillText(null)}
            assets={o.assets}
            integrations={o.integrations}
            products={o.products}
            disabled={o.isLoading}
            onSubmit={o.handleSend}
            onUploadFile={o.uploadFile}
            onSelectPrompt={(text) => o.setPrefillText(text)}
            onDismissWelcome={() => o.setWelcomeFlow(false)}
            showSuggestivePrompts={!o.plan}
            compact={!!o.plan}
            chatImages={o.chatImages}
            welcomeFlow={o.welcomeFlow}
            {...footerProps}
          />
        ) : o.hasActiveConversation && o.centerView === "plan" ? (
          <PlanView o={o} />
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

function PlanView({ o }) {
  if (o.plan) {
    return (
      <PlanBriefView
        key={`plan-brief-${o.homeResetKey}`}
        plan={o.plan}
        assets={o.assets}
        onBackToChat={() => o.setCenterView("chat")}
        onApprove={o.approvePlan}
        onPush={o.pushToMeta}
        onUpdate={o.updatePlan}
      />
    );
  }
  if (o.isPlanLoading) {
    return (
      <motion.div key="plan-loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-6 h-6 border-2 border-sky border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate">Loading your campaign plan...</p>
        </div>
      </motion.div>
    );
  }
  return (
    <motion.div key="plan-error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 flex items-center justify-center">
      <div className="text-center space-y-3">
        <p className="text-sm text-apricot font-medium">Failed to load campaign plan</p>
        <p className="text-xs text-slate">{o.planError?.message || "Plan not found"}</p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button type="button" onClick={() => o.mutatePlan?.()} className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky text-paper hover:bg-sky/90 transition-colors">Try again</button>
          <button type="button" onClick={() => o.setCenterView("chat")} className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate/20 text-ink hover:bg-slate/5 transition-colors">Back to chat</button>
        </div>
      </div>
    </motion.div>
  );
}

function ChatView({ o, footerProps }) {
  return (
    <div key={`active-${o.homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <ActiveView
          messages={o.msgs}
          isLoading={o.showLoading}
          streamingContent={o.streamingContent}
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
          intakeActive={o.intakeActive}
          intakeInitialAnswers={o.intakeInitialAnswers}
          intakeSuggestedAnswers={o.intakeSuggestedAnswers}
          intakeQuestions={o.intakeQuestions}
          intakeCancelled={o.intakeCancelled}
          intakePaused={o.intakePaused}
          intakeResumeStep={o.intakeResumeStep}
          onSubmitIntake={o.submitIntakeAnswers}
          onReviseIntake={o.reviseIntake}
          onCancelIntake={o.cancelIntake}
          onPauseIntakeForChat={o.pauseIntakeForChat}
          onResumeIntake={o.resumeIntake}
          onUploadFile={o.uploadFile}
          onNewChat={o.handleNewChat}
          latestPlanMessageId={o.latestPlanMessageId}
          planRevising={o.planRevising}
          chatImages={o.chatImages}
          onIntakeProgressChange={o.trackIntakeProgress}
        />
      </div>

      <div className="relative flex-shrink-0">
        <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
        <div className="bg-paper px-6 pt-2">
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
              onSubmit={o.handleSend}
              assets={o.assets}
              integrations={o.integrations}
              products={o.products}
              disabled={o.isLoading || o.intakeActive}
              isLoading={o.isLoading}
              onUploadFile={o.uploadFile}
              compact={!!o.plan}
              prefillText={o.prefillText}
              onPrefillConsumed={() => o.setPrefillText(null)}
              intakeActive={o.intakeActive}
              intakePaused={o.intakePaused}
              onResumeIntake={o.resumeIntake}
              chatImages={o.chatImages}
            />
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
