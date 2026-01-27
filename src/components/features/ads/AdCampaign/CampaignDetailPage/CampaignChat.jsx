"use client";

import { useState } from "react";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";

const SUGGESTED_PROMPTS = [
  "How can I improve this campaign's CTR?",
  "Is my budget being spent efficiently?",
  "What audience should I target next?",
];

export default function CampaignChat({ campaign }) {
  const [message, setMessage] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    // TODO: Integrate with chat API
    console.log("Send message:", message, "for campaign:", campaign.id);
    setMessage("");
  };

  return (
    <div className="h-[600px] flex flex-col border border-slate/20 rounded-xl bg-paper">
      <div className="p-4 border-b border-slate/10">
        <h3 className="font-medium text-ink">Chat with Blot</h3>
        <p className="text-xs text-slate">Get AI-powered advice for this campaign</p>
      </div>

      <div className="flex-1 p-4 overflow-y-auto">
        <div className="space-y-3">
          <p className="text-sm text-slate">
            Hi! I can help you optimize <span className="text-ink font-medium">{campaign.name}</span>. 
            What would you like to know?
          </p>
          <div className="space-y-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => setMessage(prompt)}
                className="block w-full text-left px-3 py-2 text-sm text-plum bg-plum/5 rounded-lg hover:bg-plum/10 transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-slate/10">
        <div className="flex gap-2">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ask about this campaign..."
            className="flex-1 px-4 py-2 text-sm border border-slate/20 rounded-lg focus:outline-none focus:border-plum"
          />
          <button
            type="submit"
            disabled={!message.trim()}
            className="p-2 bg-plum text-white rounded-lg hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <PaperAirplaneIcon className="w-5 h-5" />
          </button>
        </div>
      </form>
    </div>
  );
}
