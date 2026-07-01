"use client";

import { motion } from "motion/react";
import { ChatHistory, ChatHistorySkeleton } from "@/components/features/chat";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

/**
 * Content shown above the chat input when the user is in a conversation.
 * ChatInput and HomeFooter are rendered by the parent layout so they stay fixed during the
 * idle → active transition — only this ChatHistory swaps in for the greeting.
 */
export default function ActiveView({
  messages,
  isLoading,
  isLoadingHistory = false,
  isLoadingOlder = false,
  streamingContent,
  ackContent,
  streamingPromptForChoice,
  thinkingStep,
  thinkingContent,
  pipelineSteps,
  conversationId,
  scrollContainerRef,
  innerContentRef,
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
  onUploadFile,
  onNewChat,
  latestPlanMessageId,
  planRevising,
  chatImages,
  planViewed,
  onPlanEditApply,
  currentPlan,
  products = [],
  assets = [],
  footer = null,
}) {
  // The input lives inside the scroll container as a sticky-bottom element (not
  // an overlay floating on top), so wheeling anywhere over it — including the
  // image row — scrolls the conversation natively. Messages still scroll behind
  // it, and innerContentRef wraps both so auto-scroll-to-bottom still fires when
  // either the messages or the input region change height.
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />
      <div ref={scrollContainerRef} className="flex flex-col flex-1 min-h-0 h-0 overflow-y-auto overflow-x-hidden">
        {/* flex-1 makes this wrapper fill the viewport when the conversation is
            short (so the input stays pinned to the bottom) and grow past it when
            there are enough messages to scroll. */}
        <div ref={innerContentRef} className="flex flex-col flex-1">
          <motion.div
            key="active"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
            className="w-full px-2 pr-4 flex-1 pb-4"
          >
            <div className="max-w-2xl mx-auto">
            {isLoadingOlder && (
              <div className="flex justify-center py-3">
                <LoadingSpinner size="sm" />
              </div>
            )}
            {isLoadingHistory ? (
              <ChatHistorySkeleton />
            ) : (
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
            onUploadFile={onUploadFile}
            onNewChat={onNewChat}
            latestPlanMessageId={latestPlanMessageId}
            planRevising={planRevising}
            chatImages={chatImages}
            planViewed={planViewed}
            onPlanEditApply={onPlanEditApply}
            currentPlan={currentPlan}
            products={products}
            assets={assets}
          />
            )}
            </div>
          </motion.div>
          {footer}
        </div>
      </div>
    </div>
  );
}
