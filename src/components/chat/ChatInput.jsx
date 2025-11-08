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

  const handleKeyDown = (e) => {
    // Submit on Enter (allow Shift + Enter for new lines)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault(); // Prevent default new line behavior
      handleSubmit(e);
    }
  };

  return (
    <div className="mt-6">
      <form onSubmit={handleSubmit}>
        <div className="bg-white/60 border border-neutral-dark/10 rounded-2xl focus-within:bg-white transition-colors duration-300 p-3">
          <div className="flex items-center gap-3">
            <textarea
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              onInput={(e) => {
                e.target.style.height = "auto";
                e.target.style.height = e.target.scrollHeight + "px";
              }}
              placeholder="Type your message..."
              className="flex-1 p-0 resize-none focus:outline-none bg-transparent text-bg-dark placeholder:text-neutral-dark/50 text-sm leading-relaxed overflow-hidden max-h-32"
              disabled={isLoading}
              rows={1}
            />
            <button
              type="submit"
              disabled={isLoading || !inputMessage.trim()}
              className="flex-shrink-0 w-8 h-8 bg-bg-dark text-white hover:bg-bg-dark/80 disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center rounded-xl"
            >
              <ArrowUpIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
