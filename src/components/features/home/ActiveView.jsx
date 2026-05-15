"use client";

import { motion } from "motion/react";
import { ChatHistory } from "@/components/features/chat";

/**
 * Content shown above the chat input when the user is in a conversation.
 * ChatInput and HomeFooter are rendered by the parent layout so they stay fixed during the
 * idle → active transition — only this ChatHistory swaps in for the greeting.
 */
export default function ActiveView({
  messages,
  isLoading,
  streamingContent,
  ackContent,
  streamingPromptForChoice,
  thinkingStep,
  thinkingContent,
  pipelineSteps,
  conversationId,
  messagesEndRef,
  scrollContainerRef,
  onRefetchMessages,
  onRejectWithFollowUp,
  onSendMessage,
  onProductSelectionConfirm,
  hasAudienceTypeSelected,
  hasProductImagesSelected,
  productImagesSelectionStatus,
  optimisticProductImagesResolved,
  hasBudgetAndObjective,
  onViewPlan,
  streamingPlanData,
  intakeActive,
  intakeDrafting,
  intakeInitialAnswers,
  intakeSuggestedAnswers,
  intakeQuestions,
  intakeCancelled,
  intakePaused,
  intakeResumeStep,
  onSubmitIntake,
  onReviseIntake,
  onCancelIntake,
  onPauseIntakeForChat,
  onResumeIntake,
  onUploadFile,
  onNewChat,
  latestPlanMessageId,
  planRevising,
  chatImages,
  onIntakeProgressChange,
  planViewed,
  onPlanEditApply,
  currentPlan,
}) {
  return (
    <motion.div
      key="active"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex-1 flex flex-col overflow-hidden min-h-0"
    >
      <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />
      <div ref={scrollContainerRef} className="flex-1 min-h-0 h-0 overflow-y-auto overflow-x-hidden px-6">
        <div className="w-full max-w-2xl mx-auto pb-48">
          <ChatHistory
            messages={messages}
            isLoading={isLoading}
            streamingContent={streamingContent}
            ackContent={ackContent}
            streamingPromptForChoice={streamingPromptForChoice}
            thinkingStep={thinkingStep}
            thinkingContent={thinkingContent}
            pipelineSteps={pipelineSteps}
            conversationId={conversationId}
            onRefetchMessages={onRefetchMessages}
            onRejectWithFollowUp={onRejectWithFollowUp}
            onSendMessage={onSendMessage}
            onProductSelectionConfirm={onProductSelectionConfirm}
            hasAudienceTypeSelected={hasAudienceTypeSelected}
            hasProductImagesSelected={hasProductImagesSelected}
            productImagesSelectionStatus={productImagesSelectionStatus}
            optimisticProductImagesResolved={optimisticProductImagesResolved}
            hasBudgetAndObjective={hasBudgetAndObjective}
            onViewPlan={onViewPlan}
            streamingPlanData={streamingPlanData}
            intakeActive={intakeActive}
            intakeDrafting={intakeDrafting}
            intakeInitialAnswers={intakeInitialAnswers}
            intakeSuggestedAnswers={intakeSuggestedAnswers}
            intakeQuestions={intakeQuestions}
            intakeCancelled={intakeCancelled}
            intakePaused={intakePaused}
            intakeResumeStep={intakeResumeStep}
            onSubmitIntake={onSubmitIntake}
            onReviseIntake={onReviseIntake}
            onCancelIntake={onCancelIntake}
            onPauseIntakeForChat={onPauseIntakeForChat}
            onResumeIntake={onResumeIntake}
            onUploadFile={onUploadFile}
            onNewChat={onNewChat}
            latestPlanMessageId={latestPlanMessageId}
            planRevising={planRevising}
            chatImages={chatImages}
            onIntakeProgressChange={onIntakeProgressChange}
            planViewed={planViewed}
            onPlanEditApply={onPlanEditApply}
            currentPlan={currentPlan}
          />
          <div ref={messagesEndRef} />
        </div>
      </div>
    </motion.div>
  );
}
