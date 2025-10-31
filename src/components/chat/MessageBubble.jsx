"use client";

import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";

export default function MessageBubble({ message, userName = "You" }) {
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
    <div ref={messageRef} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] px-4 py-3 rounded-lg ${
          isUser
            ? "bg-blue-600 text-white"
            : "bg-white border border-gray-200 text-gray-900"
        }`}
      >
        {isUser ? (
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        ) : (
          <div className="text-sm">
            <ReactMarkdown
              components={{
                h2: ({ children }) => <h2 className="text-base font-semibold text-gray-900 mt-5 mb-3">{children}</h2>,
                h3: ({ children }) => <h3 className="text-sm font-medium text-gray-900 mt-4 mb-2">{children}</h3>,
                p: ({ children }) => <p className="text-gray-900 leading-normal mb-4 last:mb-0">{children}</p>,
                ul: ({ children }) => <ul className="space-y-2 ml-4 mb-4">{children}</ul>,
                ol: ({ children }) => <ol className="space-y-2 ml-4 mb-4">{children}</ol>,
                li: ({ children }) => <li className="text-gray-900 leading-normal">{children}</li>,
                strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
                em: ({ children }) => <em className="italic">{children}</em>,
                code: ({ inline, children }) => 
                  inline ? (
                    <code className="bg-blue-50 text-blue-900 px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>
                  ) : (
                    <code className="block bg-gray-50 text-gray-900 p-3 rounded text-xs font-mono overflow-x-auto my-2">{children}</code>
                  ),
                a: ({ href, children }) => <a href={href} className="text-blue-600 hover:underline font-medium" target="_blank" rel="noopener noreferrer">{children}</a>,
              }}
            >
              {displayedContent}
            </ReactMarkdown>
            {!isComplete && <span className="inline-block w-1 h-4 bg-gray-400 animate-pulse ml-0.5"></span>}
          </div>
        )}
        <p className={`text-xs mt-2 font-medium ${isUser ? "text-blue-100" : "text-gray-500"}`}>
          {displayName}
        </p>
      </div>
    </div>
  );
}
