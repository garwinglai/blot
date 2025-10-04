"use client";

import { useState } from "react";
import {
  ChatBubbleLeftRightIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import MessageBubble from "./MessageBubble";
import LoadingBubble from "./LoadingBubble";
import ChatInput from "./ChatInput";

export default function ChatInterface({ onToggleCollapse, isCollapsed }) {
  const [messages, setMessages] = useState([
    {
      id: 1,
      type: "user",
      content: "Hello! How can I help you today?",
      timestamp: new Date().toLocaleTimeString(),
    },
    {
      id: 2,
      type: "assistant",
      content:
        "Hi there! I'm Lumi AI, your intelligent assistant. I can help you with a wide variety of tasks including coding, writing, analysis, creative projects, and much more. What would you like to work on today?",
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);

  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSendMessage = async (message) => {
    if (!message.trim()) return;

    const userMessage = {
      id: messages.length + 1,
      type: "user",
      content: message,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage("");
    setIsLoading(true);

    // Simulate AI response
    setTimeout(() => {
      const assistantMessage = {
        id: messages.length + 2,
        type: "assistant",
        content:
          "I understand your question. Let me help you with that. This is a simulated response from Lumi AI. In a real implementation, this would connect to your AI service.",
        timestamp: new Date().toLocaleTimeString(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
      setIsLoading(false);
    }, 1500);
  };

  if (isCollapsed) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-gray-100 rounded-lg transition-colors duration-200 group"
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
    <div className="h-full flex flex-col">
      {/* Chat Header */}
      <div className="border-b border-gray-200 p-4 bg-white flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Ask Lumi</h1>
          <p className="text-xs text-gray-500">AI assistant ready to help</p>
        </div>
        <button
          onClick={onToggleCollapse}
          className="p-1 hover:bg-gray-100 rounded-md transition-colors duration-200"
          title="Collapse chat"
        >
          <ChevronRightIcon className="w-4 h-4 text-gray-500" />
        </button>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {/* Loading indicator */}
        {isLoading && <LoadingBubble />}
      </div>

      {/* Input Area */}
      <ChatInput
        inputMessage={inputMessage}
        setInputMessage={setInputMessage}
        isLoading={isLoading}
        onSendMessage={handleSendMessage}
      />
    </div>
  );
}
