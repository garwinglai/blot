"use client";

import { motion } from "motion/react";
import { ChatHistory, ChatHistorySkeleton } from "@/components/features/chat";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";

/**
 * The conversation view. The parent passes the composer in as `footer`.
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
  thinkingHeadline = null,
  pipelineSteps,
  conversationId,
  scrollContainerRef,
  innerContentRef,
  onRefetchMessages,
  onRejectWithFollowUp,
  onSendMessage,
  onProductSelectionConfirm,
  onViewPlan,
  streamingPlanData,
  onUploadFile,
  onNewChat,
  latestPlanMessageId,
  planRevising,
  planViewed,
  onPlanEditApply,
  currentPlan,
  products = [],
  assets = [],
  footer = null,
  /**
   * Rendered above the message list, inside the same scroll container, so it
   * scrolls as part of the conversation. The welcome tutorial's scripted opening
   * is derived, not stored as chat_messages rows, and renders here.
   */
  prelude = null,
  /**
   * Rendered below the message list, inside the same scroll container. For
   * anything that must show under the last message while a reply is arriving.
   */
  coda = null,
}) {
  // The input lives inside the scroll container as a sticky-bottom element (not
  // an overlay floating on top), so wheeling anywhere over it — including the
  // image row — scrolls the conversation natively. Messages still scroll behind
  // it, and innerContentRef wraps both so auto-scroll-to-bottom still fires when
  // either the messages or the input region change height.
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      {/* Top fade. The chat-scope chip floats over this column as an opaque
          pill. Masking the top 2.25rem fades anything passing under it instead
          of chopping it, whether or not the chip is showing. */}
      <div
        ref={scrollContainerRef}
        // [overflow-anchor:none]: useHomeScroll owns this scroll position. Browser scroll
        // anchoring moving it on its own is what read as the reader leaving (see readerMoved).
        className="flex flex-col flex-1 min-h-0 h-0 overflow-y-auto overflow-x-hidden [overflow-anchor:none] [mask-image:linear-gradient(to_bottom,transparent_0,#000_2.25rem)]"
      >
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
            // pt-9 clears the floating chip so the newest message never comes to
            // REST underneath it — the mask above only handles the scroll-past.
            className="w-full px-4 flex-1 pt-9 pb-4"
          >
            <div className="max-w-2xl mx-auto">
            {prelude}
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
            thinkingHeadline={thinkingHeadline}
            pipelineSteps={pipelineSteps}
            conversationId={conversationId}
            onRefetchMessages={onRefetchMessages}
            onRejectWithFollowUp={onRejectWithFollowUp}
            onSendMessage={onSendMessage}
            onProductSelectionConfirm={onProductSelectionConfirm}
            onViewPlan={onViewPlan}
            streamingPlanData={streamingPlanData}
            onUploadFile={onUploadFile}
            onNewChat={onNewChat}
            latestPlanMessageId={latestPlanMessageId}
            planRevising={planRevising}
            planViewed={planViewed}
            onPlanEditApply={onPlanEditApply}
            currentPlan={currentPlan}
            products={products}
            assets={assets}
          />
            )}
            {/* Under the last message, where whatever it is waiting for will land. */}
            {coda}
            </div>
          </motion.div>
          {footer}
        </div>
      </div>
    </div>
  );
}
