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
  chatImages,
  planViewed,
  onPlanEditApply,
  currentPlan,
  products = [],
  assets = [],
  footer = null,
  /**
   * Rendered above the message list, inside the same scroll container.
   *
   * ⚠️ IT IS PART OF THE CONVERSATION, NOT A BANNER OVER IT. The welcome
   * tutorial's scripted half is derived rather than stored as chat_messages
   * rows, so it has nothing to interleave — it is what the thread opens with,
   * and Blot's first real reply lands directly underneath it in the same
   * column, at the same measure, scrolling as one thing.
   */
  prelude = null,
  /**
   * Rendered BELOW the message list, inside the same scroll container.
   *
   * ⚠️ THE BOTTOM OF THE THREAD IS A REAL PLACE AND `prelude` CANNOT REACH IT.
   * The welcome tutorial speaks after the conversation has started — a picked
   * suggestion, the closing word — and anything it wants to show WHILE that is
   * arriving has to sit under the last message, where the answer itself will land.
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
      {/* Top fade. The chat-scope chip ("Chatting with: …") floats over this
          column as an opaque pill, so a message sitting at that scroll offset
          had its first line sliced in half behind it — readable text, hidden.
          Masking the top 2.25rem means anything passing under the chip fades
          out instead of being chopped, at every scroll position, with no
          knowledge of whether the chip is showing. */}
      <div
        ref={scrollContainerRef}
        className="flex flex-col flex-1 min-h-0 h-0 overflow-y-auto overflow-x-hidden [mask-image:linear-gradient(to_bottom,transparent_0,#000_2.25rem)]"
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
            chatImages={chatImages}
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
