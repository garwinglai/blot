"use client";

import { ArrowUpIcon } from "@heroicons/react/24/outline";

export default function ChatInput({
  inputMessage,
  setInputMessage,
  isLoading,
  onSendMessage,
}) {
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || isLoading) return;
    onSendMessage(inputMessage);
  };

  return (
    <div className="mt-6">
      <form onSubmit={handleSubmit} className="relative">
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="Type your message..."
          className="w-full pl-4 pr-11 py-3 text-sm bg-white/80 rounded-2xl focus:outline-none focus:bg-white text-bg-dark placeholder:text-neutral-dark/50 transition-colors duration-300 border border-neutral-dark/10"
          disabled={isLoading}
        />
        <button
          type="submit"
          disabled={isLoading || !inputMessage.trim()}
          className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 bg-bg-dark text-white hover:bg-bg-dark/80 disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center rounded-xl"
        >
          <ArrowUpIcon className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
