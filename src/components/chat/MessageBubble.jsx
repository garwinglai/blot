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
  const messageRef = useRef(null);

  // Check if this message should show approval buttons
  const showApprovalButtons = message.showApprovalButtons && isComplete;

  // Check if this message should show skip button
  // Only show on the LATEST message to prevent clicking old skip buttons
  const showSkipButton =
    message.showSkipButton &&
    isComplete &&
    onSkipAction &&
    isLatest &&
    !isWaitingForNewResponse;

  // Debug logging for skip button
  if (!isUser && message.showSkipButton) {
    console.log("🎨 MessageBubble - Skip button check:", {
      messageShowSkipButton: message.showSkipButton,
      isComplete,
      isLatest,
      isWaitingForNewResponse,
      hasOnSkipAction: !!onSkipAction,
      willShow: showSkipButton,
      skipField: message.skipField,
      skipContext: message.skipContext,
    });
  }

  const handleButtonClick = async (action) => {
    setIsProcessing(true);
    if (onButtonAction) {
      await onButtonAction(action);
    }
    // Keep processing state - it will be cleared when new message arrives
  };

  const handleSkipClick = async () => {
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
                  p: ({ children }) => (
                    <p className="text-bg-dark leading-relaxed mb-4 last:mb-0">
                      {children}
                    </p>
                  ),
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
              {!isComplete && (
                <span className="inline-block w-0.5 h-3.5 bg-bg-dark/40 animate-pulse ml-0.5"></span>
              )}
            </div>

            {/* Approval Buttons */}
            {showApprovalButtons && onButtonAction && (
              <div className="flex gap-2 mt-4 animate-slide-down">
                <button
                  onClick={() => handleButtonClick("approve")}
                  disabled={isProcessing || isWaitingForNewResponse}
                  className="px-6 py-2.5 bg-bg-dark text-white text-sm rounded-full hover:bg-bg-dark/90 transition-all duration-300 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isProcessing ? "Processing..." : "Approve"}
                </button>
                <button
                  onClick={() => handleButtonClick("modify")}
                  disabled={isProcessing || isWaitingForNewResponse}
                  className="px-6 py-2.5 bg-white text-bg-dark text-sm rounded-full border border-bg-dark/20 hover:bg-bg-dark/5 transition-all duration-300 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Modify
                </button>
                <button
                  onClick={() => handleButtonClick("cancel")}
                  disabled={isProcessing || isWaitingForNewResponse}
                  className="px-6 py-2.5 bg-white text-neutral-dark text-sm rounded-full border border-neutral-dark/20 hover:bg-red-50 hover:text-brand-red hover:border-brand-red/30 transition-all duration-300 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Skip Button */}
            {showSkipButton && (
              <div className="flex gap-2 mt-4 animate-slide-down">
                <button
                  onClick={handleSkipClick}
                  disabled={isProcessing || isWaitingForNewResponse}
                  className="px-6 py-2.5 bg-white text-neutral-dark text-sm rounded-full border border-neutral-dark/20 hover:bg-neutral-light/50 transition-all duration-300 shadow-sm hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {isProcessing ? (
                    "Skipping..."
                  ) : (
                    <>
                      <span>Skip</span>
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13 5l7 7-7 7M5 5l7 7-7 7"
                        />
                      </svg>
                    </>
                  )}
                </button>
              </div>
            )}

            {isLatest && !isWaitingForNewResponse && (
              <div className="mt-2 animate-slide-down">
                <AnimatedLumiLogo isLoading={!isComplete} />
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
