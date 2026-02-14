"use client";

import { useRef } from "react";
import { ClockIcon, SwatchIcon } from "@heroicons/react/24/outline";
import BrandKitPopup from "./BrandKitPopup";
import SuggestivePrompts from "./SuggestivePrompts";

const FOOTER_BUTTON_CLASS =
  "flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all shrink-0";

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
}) {
  const brandKitButtonRef = useRef(null);
  return (
    <div className="flex flex-col gap-2 mt-3 min-w-0">
      {/* Single row: Previous & Brand Kit on left, CategoryRow on right */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 shrink-0">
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
          {hasActiveConversation && (
            <button onClick={onNewChat} className="text-xs text-slate hover:text-ink transition-colors shrink-0">
              New conversation
            </button>
          )}
        </div>
        {showSuggestivePrompts && onSelectPrompt && (
          <SuggestivePrompts onSelectPrompt={onSelectPrompt} buttonClass={FOOTER_BUTTON_CLASS} />
        )}
      </div>
    </div>
  );
}
