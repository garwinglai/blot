"use client";

import { ArrowUpIcon } from "@heroicons/react/24/outline";
import ProductHintButton from "../controls/ProductHintButton";
import AssetHintButton from "../controls/AssetHintButton";
import ModelSelector from "../controls/ModelSelector";
import PlanCampaignButton from "../controls/PlanCampaignButton";

export default function ChatInputToolbar({
  autoMode,
  onAutoModeChange,
  selectedModel,
  onSelectModel,
  onSubmit,
  canSubmit,
  onInsertTrigger,
  onStartPlanning = null,
  isPlanning = false,
  compact = false,
}) {
  return (
    <div className={compact ? "mt-3" : "mt-4"}>
      <div className={`flex items-center justify-between ${compact ? "gap-1.5" : "gap-2"}`}>
        <div className="flex items-center gap-2">
          <ProductHintButton onClick={() => onInsertTrigger?.("@")} />
          <AssetHintButton onClick={() => onInsertTrigger?.("#")} />
          {onStartPlanning && (
            <PlanCampaignButton onStartPlanning={onStartPlanning} isPlanning={isPlanning} />
          )}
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
