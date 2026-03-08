"use client";

import { useRef } from "react";
import { ClockIcon, SwatchIcon } from "@heroicons/react/24/outline";
import BrandKitPopup from "./BrandKitPopup";
import SuggestivePrompts from "./SuggestivePrompts";

const FOOTER_BUTTON_CLASS =
  "flex items-center gap-1.5 px-1 py-1 text-xs text-slate/50 hover:text-ink rounded-md transition-all duration-200 shrink-0 hover:translate-x-0.5";

export default function HomeFooter({
  hasActiveConversation,
  conversations,
  showBrandKit,
  brandKit,
  assets,
  onToggleLibrary,
  onToggleBrandKit,
  onCloseBrandKit,
  onNewChat,
  onSelectPrompt = null,
  showSuggestivePrompts = true,
  agentType,
}) {
  const brandKitButtonRef = useRef(null);
  return (
    <div className="flex flex-col gap-3 mt-3 min-w-0">
      {/* Previous & Brand Kit (left) / New conversation (right) */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {conversations.length > 0 && (
            <button onClick={onToggleLibrary} className={FOOTER_BUTTON_CLASS}>
              <ClockIcon className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
          )}
          <div className="relative">
            <button
              ref={brandKitButtonRef}
              onClick={onToggleBrandKit}
              className={FOOTER_BUTTON_CLASS}
            >
              <SwatchIcon className="w-3.5 h-3.5" />
              <span>Brand Kit</span>
            </button>
            <BrandKitPopup
              isOpen={showBrandKit}
              onClose={onCloseBrandKit}
              brandKit={brandKit}
              assets={assets}
              triggerRef={brandKitButtonRef}
            />
          </div>
        </div>
        {hasActiveConversation && (
          <button
            onClick={onNewChat}
            className="px-2.5 py-1 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all shrink-0"
          >
            New conversation
          </button>
        )}
      </div>

      {/* Prompt cards (below footer buttons, idle only) */}
      {showSuggestivePrompts && onSelectPrompt && (
        <SuggestivePrompts onSelectPrompt={onSelectPrompt} agentType={agentType} />
      )}
    </div>
  );
}
