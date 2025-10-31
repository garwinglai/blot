"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import AnimatedLumiLogo from "./AnimatedLumiLogo";

export default function MessageBubble({ message, userName = "You", isLatest = false, isWaitingForNewResponse = false }) {
  const isUser = message.type === "user";
  const displayName = isUser ? userName : "Lumi";
  const shouldTypewrite = !isUser && message.shouldTypewrite;
  const [displayedContent, setDisplayedContent] = useState(shouldTypewrite ? "" : message.content);
  const [isComplete, setIsComplete] = useState(!shouldTypewrite);
  const messageRef = useRef(null);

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
        messageRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      } else {
        setIsComplete(true);
        clearInterval(timer);
      }
    }, 15); // 15ms per character = ~67 chars/second

    return () => clearInterval(timer);
  }, [message.content, shouldTypewrite]);

  return (
    <div ref={messageRef} className={`flex ${isUser ? "justify-start" : "justify-start"} mb-6`}>
      <div className="flex flex-col items-start w-full max-w-[85%]">
        {isUser ? (
          <div className="bg-bg-dark text-white rounded-2xl rounded-bl-sm px-4 py-3">
            <p className="text-sm font-light whitespace-pre-wrap">{message.content}</p>
          </div>
        ) : (
          <>
            <div className="text-sm font-light text-bg-dark w-full">
              <ReactMarkdown
                components={{
                  h2: ({ children }) => <h2 className="text-base font-medium text-bg-dark mt-5 mb-3">{children}</h2>,
                  h3: ({ children }) => <h3 className="text-sm font-medium text-bg-dark mt-4 mb-2">{children}</h3>,
                  p: ({ children }) => <p className="text-bg-dark leading-relaxed mb-4 last:mb-0">{children}</p>,
                  ul: ({ children }) => <ul className="space-y-2 ml-4 mb-4">{children}</ul>,
                  ol: ({ children }) => <ol className="space-y-2 ml-4 mb-4">{children}</ol>,
                  li: ({ children }) => <li className="text-bg-dark leading-relaxed">{children}</li>,
                  strong: ({ children }) => <strong className="font-medium text-bg-dark">{children}</strong>,
                  em: ({ children }) => <em className="italic">{children}</em>,
                  code: ({ inline, children }) =>
                    inline ? (
                      <code className="bg-bg-dark/5 text-bg-dark px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>
                    ) : (
                      <code className="block bg-bg-dark/5 text-bg-dark p-3 rounded-xl text-xs font-mono overflow-x-auto my-2">{children}</code>
                    ),
                  a: ({ href, children }) => <a href={href} className="text-bg-dark underline decoration-bg-dark/30 hover:decoration-bg-dark" target="_blank" rel="noopener noreferrer">{children}</a>,
                }}
              >
                {displayedContent}
              </ReactMarkdown>
              {!isComplete && <span className="inline-block w-0.5 h-3.5 bg-bg-dark/40 animate-pulse ml-0.5"></span>}
            </div>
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
