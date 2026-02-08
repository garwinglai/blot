"use client";

import { ClockIcon, SwatchIcon } from "@heroicons/react/24/outline";
import BrandKitPopup from "./BrandKitPopup";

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
}) {
  return (
    <div className="flex items-center justify-between mt-3">
      <div className="flex items-center gap-2">
        {conversations.length > 0 && (
          <button
            onClick={onToggleLibrary}
            className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all"
          >
            <ClockIcon className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>
        )}
        {hasActiveConversation && (
          <button
            onClick={onNewChat}
            className="text-xs text-slate hover:text-ink transition-colors"
          >
            New conversation
          </button>
        )}
      </div>
      <div className="relative">
        <button
          onClick={onToggleBrandKit}
          className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all"
        >
          <SwatchIcon className="w-3.5 h-3.5" />
          <span>Brand Kit</span>
        </button>
        <BrandKitPopup
          isOpen={showBrandKit}
          onClose={onCloseBrandKit}
          brandKit={brandKit}
          assets={assets}
        />
      </div>
    </div>
  );
}
