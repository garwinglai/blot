"use client";

import { useState } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

const SUGGESTED_PROMPTS = [
  "How can I improve this campaign's CTR?",
  "Is my budget being spent efficiently?",
  "What audience should I target next?",
];

export default function CampaignChat({ campaign }) {
  const [message, setMessage] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    // TODO: Integrate with chat API
    console.log("Send message:", message, "for campaign:", campaign.id);
    setMessage("");
  };

  return (
    <div className="sticky top-8 h-[calc(100vh-8rem)] flex flex-col rounded-xl border border-slate/10 bg-gradient-to-b from-plum/[0.02] to-paper">
      {/* Header */}
      <div className="p-4 border-b border-slate/10">
        <h3 className="font-medium text-ink">Chat with Blot</h3>
        <p className="text-xs text-slate">Get AI-powered advice for this campaign</p>
      </div>

      {/* Messages area - centered content */}
      <div className="flex-1 flex flex-col justify-center p-4 overflow-y-auto">
        <div className="space-y-3">
          <p className="text-sm text-slate text-center">
            Hi! I can help you optimize <span className="text-ink font-medium">{campaign.name}</span>. 
            What would you like to know?
          </p>
          <div className="space-y-2 mt-4">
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

      {/* Input area */}
      <div className="p-4 border-t border-slate/10">
        <form onSubmit={handleSubmit}>
          <div className="relative">
            {/* Glow effect */}
            <GlowEffect
              colors={GLOW_COLORS}
              mode="rotate"
              blur="medium"
              duration={5}
              className="rounded-xl"
            />
            
            {/* Black input box */}
            <div 
              className="relative bg-ink px-4 py-3 flex items-center gap-2 border border-slate/50"
              style={{ borderRadius: "12px 12px 12px 0" }}
            >
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ask about this campaign..."
                className="flex-1 bg-transparent text-paper text-sm outline-none placeholder:text-slate"
              />
              <button
                type="submit"
                disabled={!message.trim()}
                className="flex items-center justify-center w-8 h-8 rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                aria-label="Send message"
              >
                <ArrowUpIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
