"use client";

import { useState, useEffect, useCallback } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import UrlInputOption from "./UrlInputOption";

/**
 * Landing page card — single URL selection (website or custom).
 * Per-product URLs removed (1 product per campaign).
 */
export default function IntakeLandingPageCard({
  websiteUrl,
  selected,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  prefillUrl,
}) {
  const [activeOption, setActiveOption] = useState(() => {
    if (selected?.id === "lp_website") return "website";
    if (selected?.id === "lp_custom") return "custom";
    if (selected?.id === "chat_more") return "chat";
    return null;
  });
  const [customUrl, setCustomUrl] = useState(() => selected?.isCustom ? selected.label : (prefillUrl || ""));
  const isPrefilled = !selected?.isCustom && !!prefillUrl && customUrl === prefillUrl;

  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const handleSelectWebsite = () => {
    if (disabled) return;
    setActiveOption("website");
    onSelect({ id: "lp_website", label: websiteUrl, mode: "single" });
  };

  const handleCustomUrlSubmit = (resolvedUrl) => {
    if (disabled) return;
    setActiveOption("custom");
    onSelect({ id: "lp_custom", label: resolvedUrl, mode: "single", isCustom: true });
  };

  return (
    <div className="flex flex-col gap-3">
      {websiteUrl && (
        <OptionButton index={1} onClick={handleSelectWebsite} disabled={disabled} isSelected={activeOption === "website"}>
          <span className="text-[14px] font-medium leading-snug text-ink truncate">{websiteUrl}</span>
          <span className="text-[12px] leading-snug text-slate/70">Your main website</span>
        </OptionButton>
      )}

      <UrlInputOption
        index={websiteUrl ? 2 : 1}
        value={customUrl}
        onChange={setCustomUrl}
        onSubmit={handleCustomUrlSubmit}
        onFocus={() => setActiveOption("custom")}
        isFocused={activeOption === "custom"}
        isSelected={activeOption === "custom" && selected?.id === "lp_custom"}
        disabled={disabled}
        placeholder="Type a URL"
        onRegisterInput={() => {}}
      />
      {isPrefilled && (
        <span className="text-[11px] text-slate/50 -mt-2 ml-9">from your earlier message</span>
      )}

      <button
        type="button"
        onClick={() => { setActiveOption("chat"); onChatAbout?.(); }}
        disabled={disabled}
        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border border-transparent hover:border-plum/40 hover:bg-slate/5"
      >
        <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${activeOption === "chat" ? "bg-ink" : ""}`}>
          <ChatBubbleLeftIcon className={`w-4 h-4 shrink-0 ${activeOption === "chat" ? "text-paper" : "text-slate/50"}`} />
        </span>
        <span className="text-[14px] text-slate/70">Chat more about this</span>
      </button>
    </div>
  );
}

function OptionButton({ index, onClick, disabled, isSelected, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`
        group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
        border-transparent hover:border-plum/40 hover:bg-slate/5
        ${disabled ? "cursor-not-allowed opacity-60" : ""}
      `}
    >
      <span className={`
        w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
        ${isSelected ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
      `}>
        {index}
      </span>
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">{children}</div>
    </button>
  );
}
