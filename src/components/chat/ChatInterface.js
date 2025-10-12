"use client";

import { useState } from "react";
import { ChatBubbleLeftRightIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import MessageBubble from "./MessageBubble";
import LoadingBubble from "./LoadingBubble";
import ChatInput from "./ChatInput";

export default function ChatInterface({ 
  onToggleCollapse = null, 
  isCollapsed = false,
  fullPage = false 
}) {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSendMessage = async (message) => {
    if (!message.trim()) return;

    const userMessage = {
      id: Date.now(),
      type: "user",
      content: message,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to get response");
      }

      const assistantMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: data.response,
        timestamp: new Date().toLocaleTimeString(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      console.error("Error:", error);

      const errorMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  // Collapsed sidebar view
  if (isCollapsed) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-gray-100 rounded-lg transition-colors group"
          title="Expand chat"
        >
          <ChatBubbleLeftRightIcon className="w-6 h-6 text-gray-500 group-hover:text-blue-600" />
        </button>
        <div className="mt-2 text-xs text-gray-400 transform -rotate-90 whitespace-nowrap">
          Chat
        </div>
      </div>
    );
  }

  return (
    <div className={fullPage ? "h-screen bg-gray-50 flex flex-col" : "h-full flex flex-col"}>
      {/* Header */}
      <div className="border-b border-gray-200 p-4 bg-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          {fullPage && (
            <div className="p-2 bg-blue-100 rounded-lg">
              <ChatBubbleLeftRightIcon className="w-6 h-6 text-blue-600" />
            </div>
          )}
          <div>
            <h1 className={fullPage ? "text-xl font-semibold text-gray-900" : "text-lg font-semibold text-gray-900"}>
              {fullPage ? "Chat" : "Ask Lumi"}
            </h1>
            <p className="text-xs text-gray-500">AI Marketing Assistant</p>
          </div>
        </div>
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="p-1 hover:bg-gray-100 rounded-md transition-colors"
            title="Collapse chat"
          >
            <ChevronRightIcon className="w-4 h-4 text-gray-500" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div className={`flex-1 overflow-y-auto ${fullPage ? 'p-4' : 'p-3'}`}>
        {messages.length === 0 && !isLoading ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center max-w-md px-4">
              <div className={`bg-gradient-to-br from-blue-100 to-purple-100 rounded-full mx-auto mb-4 flex items-center justify-center ${fullPage ? 'w-20 h-20' : 'w-16 h-16'}`}>
                <ChatBubbleLeftRightIcon className={`text-blue-600 ${fullPage ? 'w-10 h-10' : 'w-8 h-8'}`} />
              </div>
              <h3 className={`font-semibold text-gray-900 mb-3 ${fullPage ? 'text-2xl' : 'text-base'}`}>
                Hi! I'm Lumi
              </h3>
              <p className={`text-gray-600 mb-4 ${fullPage ? 'text-sm' : 'text-xs'}`}>
                Your AI marketing assistant. I can help you create and optimize ad campaigns.
              </p>
              <div className="space-y-2 text-left">
                <p className={`text-gray-500 font-medium mb-2 ${fullPage ? 'text-sm' : 'text-xs'}`}>Try asking:</p>
                <button
                  onClick={() => setInputMessage("Create a Meta ad campaign for my business")}
                  className={`w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 ${fullPage ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'}`}
                >
                  Create a Meta ad campaign for my business
                </button>
                <button
                  onClick={() => setInputMessage("Help me analyze my brand")}
                  className={`w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 ${fullPage ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'}`}
                >
                  Help me analyze my brand
                </button>
                <button
                  onClick={() => setInputMessage("What can you do?")}
                  className={`w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 ${fullPage ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'}`}
                >
                  What can you do?
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            {isLoading && <LoadingBubble />}
          </div>
        )}
      </div>

      {/* Input */}
      <ChatInput
        inputMessage={inputMessage}
        setInputMessage={setInputMessage}
        isLoading={isLoading}
        onSendMessage={handleSendMessage}
      />
    </div>
  );
}
