"use client";

import ReactMarkdown from "react-markdown";

export default function MessageBubble({ message, userName = "You" }) {
  const isUser = message.type === "user";
  const displayName = isUser ? userName : "Lumi";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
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
          <div className="text-sm prose prose-sm max-w-none prose-headings:mt-3 prose-headings:mb-2 prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5">
            <ReactMarkdown
              components={{
                h1: ({ children }) => <h1 className="text-lg font-bold text-gray-900 border-b border-gray-200 pb-1">{children}</h1>,
                h2: ({ children }) => <h2 className="text-base font-bold text-gray-900">{children}</h2>,
                h3: ({ children }) => <h3 className="text-sm font-semibold text-gray-900">{children}</h3>,
                p: ({ children }) => <p className="text-gray-900 leading-relaxed">{children}</p>,
                ul: ({ children }) => <ul className="list-disc list-inside space-y-1 text-gray-900">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal list-inside space-y-1 text-gray-900">{children}</ol>,
                li: ({ children }) => <li className="text-gray-900">{children}</li>,
                strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
                em: ({ children }) => <em className="italic text-gray-800">{children}</em>,
                code: ({ inline, children }) => 
                  inline ? (
                    <code className="bg-gray-100 text-gray-900 px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>
                  ) : (
                    <code className="block bg-gray-100 text-gray-900 p-2 rounded text-xs font-mono overflow-x-auto">{children}</code>
                  ),
                a: ({ href, children }) => <a href={href} className="text-blue-600 hover:underline" target="_blank" rel="noopener noreferrer">{children}</a>,
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}
        <p className={`text-xs mt-2 font-medium ${isUser ? "text-blue-100" : "text-gray-500"}`}>
          {displayName}
        </p>
      </div>
    </div>
  );
}
