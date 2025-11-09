"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import AnimatedLumiLogo from "./AnimatedLumiLogo";

export default function MessageBubble({
  message,
  userName = "You",
  isLatest = false,
  isWaitingForNewResponse = false,
  onButtonAction,
  onSkipAction,
}) {
  const isUser = message.type === "user";
  const displayName = isUser ? userName : "Lumi";
  const shouldTypewrite = !isUser && message.shouldTypewrite;
  const [displayedContent, setDisplayedContent] = useState(
    shouldTypewrite ? "" : message.content
  );
  const [isComplete, setIsComplete] = useState(!shouldTypewrite);
  const [isProcessing, setIsProcessing] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const messageRef = useRef(null);

  // Check if this message should show approval buttons
  const showApprovalButtons = message.showApprovalButtons && isComplete;
  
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

  // Check if this message should show skip button
  // Only show on the LATEST message to prevent clicking old skip buttons
  // BUT if already skipped, keep showing it regardless of isLatest or isWaitingForNewResponse
  const showSkipButton =
    message.showSkipButton &&
    isComplete &&
    onSkipAction &&
    (skipped || (isLatest && !isWaitingForNewResponse));

  const handleButtonClick = async (action) => {
    setIsProcessing(true);
    if (onButtonAction) {
      await onButtonAction(action);
    }
    // Keep processing state - it will be cleared when new message arrives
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
    const content = message.content;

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
  }, [message.content, shouldTypewrite]);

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
            {/* Only show AI message content if NOT showing approval buttons */}
            {!showApprovalButtons && (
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

            {/* Post Preview with Approval Buttons */}
            {showApprovalButtons && onButtonAction && postPreview && (
              <div className="w-full">
                {/* Brief intro text */}
                <p className="text-sm text-bg-dark mb-3">
                  Here&apos;s your X post preview:
                </p>
              <div className="mt-4 animate-slide-down">
                <div className="relative border border-bg-dark/20 rounded-lg p-4 bg-white hover:border-bg-dark/30 transition-colors group">
                  {/* Post Preview Content */}
                  <div className="pr-2 pb-2">
                    <p className="text-sm text-bg-dark whitespace-pre-wrap leading-relaxed">
                      {postPreview}
                    </p>
                  </div>

                  {/* Approval Buttons - Bottom Right */}
                  <div className="flex gap-1.5 justify-end mt-3 pt-3 border-t border-bg-dark/10">
                    <button
                      onClick={() => handleButtonClick("approve")}
                      disabled={isProcessing || isWaitingForNewResponse}
                      className="px-3 py-1.5 text-xs font-medium text-green-700 hover:text-green-800 hover:bg-green-50 rounded transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                      title="Approve post"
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
                      {isProcessing ? "Processing..." : "Approve"}
                    </button>
                    <button
                      onClick={() => handleButtonClick("cancel")}
                      disabled={isProcessing || isWaitingForNewResponse}
                      className="px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                      title="Reject post"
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
                      Reject
                    </button>
                  </div>
                </div>
              </div>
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

            {isLatest && !isWaitingForNewResponse && (
              <div className="mt-6 -ml-1 animate-slide-down">
                <AnimatedLumiLogo
                  isLoading={!isComplete && displayedContent.length === 0}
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
      `}</style>
    </div>
  );
}
