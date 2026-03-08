"use client";

import { ArrowUpIcon } from "@heroicons/react/24/outline";
import AtMentionButton from "../controls/AtMentionButton";
import AspectRatioSelector from "../controls/AspectRatioSelector";
import AgentModeSelector from "../controls/AgentModeSelector";
import ModelSelector from "../controls/ModelSelector";

export default function ChatInputToolbar({
  autoMode,
  onAutoModeChange,
  selectedModel,
  onSelectModel,
  onSubmit,
  canSubmit,
  compact = false,
}) {
  return (
    <div className={compact ? "mt-3" : "mt-4"}>
      <div className={`flex items-center justify-between ${compact ? "gap-1.5" : "gap-2"}`}>
        <div className="flex items-center gap-2">
          <AtMentionButton />
          <AspectRatioSelector />
          <div className="ml-2">
            <AgentModeSelector />
          </div>
        </div>
        <div className={`flex items-center ${compact ? "gap-1.5" : "gap-2"}`}>
          <ModelSelector
            autoMode={autoMode}
            onAutoModeChange={onAutoModeChange}
            selectedModel={selectedModel}
            onSelectModel={onSelectModel}
          />
          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSubmit}
            className={`flex items-center justify-center rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed ${compact ? "w-7 h-7" : "w-9 h-9"}`}
            aria-label="Send message"
          >
            <ArrowUpIcon className={compact ? "w-4 h-4" : "w-5 h-5"} />
          </button>
        </div>
      </div>

    </div>
  );
}
