"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import AnimatedBlotLogo from "./AnimatedBlotLogo";

export default function MessageBubble({
  message,
  userName = "You",
  isLatest = false,
  isWaitingForNewResponse = false,
  onButtonAction,
  onSkipAction,
}) {
  const isUser = message.type === "user";
  const displayName = isUser ? userName : "Blot";
  const shouldTypewrite = !isUser && message.shouldTypewrite;
  
  // Extract post preview text - handle array, object, and string formats
  let postPreview = message.metadata?.postPreview || message.postPreview;
  if (postPreview) {
    // If it's an array, get the first post
    if (Array.isArray(postPreview) && postPreview.length > 0) {
      postPreview = postPreview[0];
    }
    // If it's an object, extract the content
    if (postPreview && typeof postPreview === 'object') {
      postPreview = postPreview.content || postPreview.text || JSON.stringify(postPreview);
    }
  }
  
  // For approval messages, typewrite the post preview instead of the message content
  const hasApprovalContent = message.showApprovalButtons && postPreview;
  const contentToTypewrite = hasApprovalContent ? postPreview : message.content;
  
  const [displayedContent, setDisplayedContent] = useState(
    shouldTypewrite ? "" : contentToTypewrite
  );
  const [isComplete, setIsComplete] = useState(!shouldTypewrite);
  const [isProcessing, setIsProcessing] = useState(false);
  // Initialize selectedAction from metadata if it exists (for persisting after refresh)
  const [selectedAction, setSelectedAction] = useState(
    message.metadata?.approvalAction || null
  );
  const [skipped, setSkipped] = useState(false);
  const messageRef = useRef(null);

  // Show approval UI if message has approval buttons (don't wait for completion)
  const showApprovalUI = message.showApprovalButtons && postPreview;

  // Check if this message should show skip button
  // Only show on the LATEST message to prevent clicking old skip buttons
  // BUT if already skipped, keep showing it regardless of isLatest or isWaitingForNewResponse
  const showSkipButton =
    message.showSkipButton &&
    isComplete &&
    onSkipAction &&
    (skipped || (isLatest && !isWaitingForNewResponse));

  const handleButtonClick = async (action) => {
    if (selectedAction) return; // Prevent clicking if already selected
    
    setSelectedAction(action);
    setIsProcessing(true);
    
    if (onButtonAction) {
      await onButtonAction(action, message.id);
    }
    
    setIsProcessing(false);
  };

  const handleSkipClick = async () => {
    if (skipped) return; // Prevent double-clicks
    setSkipped(true);
    setIsProcessing(true);
    if (onSkipAction) {
      await onSkipAction(message.skipField, message.skipContext);
    }
    // Keep processing state - it will be cleared when new message arrives
  };

  // Typewriter effect for NEW AI messages only (not from database)
  useEffect(() => {
    if (!shouldTypewrite) return;

    let index = 0;
    const content = contentToTypewrite;

    // Show instantly if message is short
    if (content.length < 50) {
      setDisplayedContent(content);
      setIsComplete(true);
      return;
    }

    // Typewriter effect
    const timer = setInterval(() => {
      if (index < content.length) {
        setDisplayedContent(content.slice(0, index + 1));
        index++;
        // Scroll into view as content grows
        messageRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "end",
        });
      } else {
        setIsComplete(true);
        clearInterval(timer);
      }
    }, 15); // 15ms per character = ~67 chars/second

    return () => clearInterval(timer);
  }, [contentToTypewrite, shouldTypewrite]);

  // Auto-scroll when skip button appears
  useEffect(() => {
    if (showSkipButton && !skipped) {
      // Small delay to ensure button is rendered before scrolling
      const timer = setTimeout(() => {
        messageRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "end",
        });
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showSkipButton, skipped]);

  return (
    <div
      ref={messageRef}
      className={`flex ${isUser ? "justify-start" : "justify-start"} mb-6`}
    >
      <div className="flex flex-col items-start w-full max-w-[85%]">
        {isUser ? (
          <div className="bg-bg-dark text-white rounded-2xl rounded-bl-sm px-4 py-3">
            <p className="text-sm font-light whitespace-pre-wrap">
              {message.content}
            </p>
          </div>
        ) : (
          <>
            {/* Post Preview with Approval Buttons - Show immediately for approval messages */}
            {showApprovalUI && onButtonAction ? (
              <div className="w-full">
                {/* Brief intro text */}
                <p className="text-sm text-bg-dark mb-3">
                  Here&apos;s your X post preview:
                </p>
                <div className="animate-slide-down">
                  <div className="relative border border-bg-dark/20 rounded-lg p-4 bg-white hover:border-bg-dark/30 transition-colors group">
                    {/* Post Preview Content with Typewriter */}
                    <div className="pr-2 pb-2 min-h-[3rem]">
                      <p className="text-sm text-bg-dark whitespace-pre-wrap leading-relaxed">
                        {displayedContent}
                        {!isComplete && (
                          <span className="inline-block w-0.5 h-3.5 bg-bg-dark/40 animate-pulse ml-0.5 align-text-bottom"></span>
                        )}
                      </p>
                    </div>

                    {/* Approval Buttons - Show only after typing is complete */}
                    {isComplete && (
                      <div className="flex gap-1.5 justify-end mt-3 pt-3 border-t border-bg-dark/10 animate-fade-in">
                        {/* Show both buttons if no action selected, or only the selected button */}
                        {(!selectedAction || selectedAction === "approve") && (
                          <button
                            onClick={() => handleButtonClick("approve")}
                            disabled={selectedAction !== null}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1 ${
                              selectedAction === "approve"
                                ? "bg-green-100 text-green-800 cursor-default"
                                : "text-green-700 hover:text-green-800 hover:bg-green-50 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title={selectedAction === "approve" ? "Approved" : "Approve post"}
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                            {selectedAction === "approve"
                              ? "Approved"
                              : isProcessing
                              ? "Processing..."
                              : "Approve"}
                          </button>
                        )}
                        {(!selectedAction || selectedAction === "cancel") && (
                          <button
                            onClick={() => handleButtonClick("cancel")}
                            disabled={selectedAction !== null}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1 ${
                              selectedAction === "cancel"
                                ? "bg-red-100 text-red-800 cursor-default"
                                : "text-red-600 hover:text-red-700 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                            title={selectedAction === "cancel" ? "Rejected" : "Reject post"}
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M6 18L18 6M6 6l12 12"
                              />
                            </svg>
                            {selectedAction === "cancel"
                              ? "Rejected"
                              : isProcessing
                              ? "Processing..."
                              : "Reject"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Regular AI message with markdown */
              <div className="text-sm font-light text-bg-dark w-full">
                <ReactMarkdown
                  components={{
                    h2: ({ children }) => (
                      <h2 className="text-base font-medium text-bg-dark mt-5 mb-3">
                        {children}
                      </h2>
                    ),
                    h3: ({ children }) => (
                      <h3 className="text-sm font-medium text-bg-dark mt-4 mb-2">
                        {children}
                      </h3>
                    ),
                    p: ({ children, node }) => {
                      // Check if this is the last paragraph
                      const isLast =
                        !isComplete &&
                        node?.position?.end?.offset === displayedContent.length;
                      return (
                        <p
                          className={`text-bg-dark leading-relaxed ${
                            isLast ? "mb-0 inline-block" : "mb-4 last:mb-0"
                          }`}
                        >
                          {children}
                          {isLast && !isComplete && (
                            <span className="inline-block w-0.5 h-3.5 bg-bg-dark/40 animate-pulse ml-0.5 align-text-bottom"></span>
                          )}
                        </p>
                      );
                    },
                    ul: ({ children }) => (
                      <ul className="space-y-2 ml-4 mb-4">{children}</ul>
                    ),
                    ol: ({ children }) => (
                      <ol className="space-y-2 ml-4 mb-4">{children}</ol>
                    ),
                    li: ({ children }) => (
                      <li className="text-bg-dark leading-relaxed">{children}</li>
                    ),
                    strong: ({ children }) => (
                      <strong className="font-medium text-bg-dark">
                        {children}
                      </strong>
                    ),
                    em: ({ children }) => <em className="italic">{children}</em>,
                    code: ({ inline, children }) =>
                      inline ? (
                        <code className="bg-bg-dark/5 text-bg-dark px-1.5 py-0.5 rounded text-xs font-mono">
                          {children}
                        </code>
                      ) : (
                        <code className="block bg-bg-dark/5 text-bg-dark p-3 rounded-xl text-xs font-mono overflow-x-auto my-2">
                          {children}
                        </code>
                      ),
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        className="text-bg-dark underline decoration-bg-dark/30 hover:decoration-bg-dark"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {children}
                      </a>
                    ),
                  }}
                >
                  {displayedContent}
                </ReactMarkdown>
              </div>
            )}

            {/* Skip Button */}
            {showSkipButton && (
              <div className="flex gap-2 mt-4 animate-slide-down">
                <button
                  onClick={handleSkipClick}
                  disabled={skipped || isProcessing || isWaitingForNewResponse}
                  className={`px-6 py-2.5 text-sm rounded-sm border transition-all duration-300 ${
                    skipped
                      ? "bg-brand-red border-brand-red text-bg-light cursor-default"
                      : "bg-transparent border-brand-red text-brand-red hover:bg-brand-red/5 disabled:opacity-50 disabled:cursor-not-allowed"
                  }`}
                >
                  {skipped ? "skipped" : "skip for now"}
                </button>
              </div>
            )}

            {/* Lantern - always shows on latest message */}
            {isLatest && (
              <div className="mt-6 -ml-1 animate-slide-down">
                <AnimatedBlotLogo
                  isLoading={isWaitingForNewResponse || (!isComplete && displayedContent.length === 0)}
                />
              </div>
            )}
          </>
        )}
      </div>
      <style jsx>{`
        @keyframes slide-down {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-slide-down {
          animation: slide-down 0.4s ease-out forwards;
        }
        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out forwards;
        }
      `}</style>
    </div>
  );
}
