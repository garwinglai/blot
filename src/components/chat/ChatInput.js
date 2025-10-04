"use client";

import { useState } from "react";
import {
  PaperAirplaneIcon,
  PlusIcon,
  ChevronDownIcon,
  SparklesIcon,
  ChartBarIcon,
} from "@heroicons/react/24/outline";

export default function ChatInput({
  inputMessage,
  setInputMessage,
  isLoading,
  onSendMessage,
}) {
  const [activeMode, setActiveMode] = useState("generate");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || isLoading) return;
    onSendMessage(inputMessage);
  };

  const handleNewChat = () => {
    // TODO: Implement new chat functionality
    console.log("New chat clicked");
  };

  const handleModeSelect = (mode) => {
    setActiveMode(mode);
    setIsDropdownOpen(false);
  };

  return (
    <div className="border-t pl-1 border-gray-200 bg-white">
      {/* Input Form */}
      <div className="p-3">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Type message..."
            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !inputMessage.trim()}
            className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 flex items-center cursor-pointer"
          >
            <PaperAirplaneIcon className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Bottom Controls */}
      <div className="px-3 pb-3 flex items-center justify-between">
        {/* Left side - Agent label and dropdown */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-md hover:bg-gray-50 transition-colors duration-200 cursor-pointer min-w-[80px]"
            >
              {activeMode === "generate" ? (
                <SparklesIcon className="w-3 h-3" />
              ) : (
                <ChartBarIcon className="w-3 h-3" />
              )}
              <span className="capitalize">{activeMode}</span>
              <ChevronDownIcon className="w-3 h-3" />
            </button>

            {/* Dropdown Menu */}
            {isDropdownOpen && (
              <div className="absolute bottom-full left-0 mb-1 w-28 bg-white border border-gray-200 rounded-md shadow-lg z-10">
                <button
                  onClick={() => handleModeSelect("generate")}
                  className={`w-full px-3 py-2 text-sm text-left hover:bg-gray-50 transition-colors duration-150 cursor-pointer flex items-center gap-2 ${
                    activeMode === "generate"
                      ? "bg-blue-50 text-blue-700 font-medium"
                      : "text-gray-700"
                  }`}
                >
                  <SparklesIcon className="w-3 h-3" />
                  Generate
                </button>
                <button
                  onClick={() => handleModeSelect("analyze")}
                  className={`w-full px-3 py-2 text-sm text-left hover:bg-gray-50 transition-colors duration-150 cursor-pointer flex items-center gap-2 ${
                    activeMode === "analyze"
                      ? "bg-blue-50 text-blue-700 font-medium"
                      : "text-gray-700"
                  }`}
                >
                  <ChartBarIcon className="w-3 h-3" />
                  Analyze
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right side - New Chat button */}
        <button
          onClick={handleNewChat}
          className="flex items-center gap-2 px-3 py-1 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 border border-gray-200 hover:border-gray-300 rounded-lg transition-all duration-200 cursor-pointer"
        >
          <PlusIcon className="w-4 h-4" />
          New Chat
        </button>
      </div>
    </div>
  );
}
