"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui/Button";

export default function ProductSelectionChoice({
  imageUrls = [],
  recommended,
  message,
  onConfirm,
  disabled,
}) {
  const [selected, setSelected] = useState(() => new Set());

  const toggle = (url) => {
    if (disabled) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const handleContinue = () => {
    if (!onConfirm || selected.size === 0) return;
    onConfirm([...selected]);
  };

  if (!imageUrls?.length) return null;

  return (
    <div
      className="mt-3 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden"
      role="group"
      aria-label="Select product images"
    >
      {message && (
        <p className="px-4 py-3 text-sm text-ink/90 border-b border-slate/10">{message}</p>
      )}
      <p className="px-4 pt-3 pb-2 text-xs text-slate/80">
        Select images to use (recommended: 1–{recommended}). Click to toggle.
      </p>
      <p className="px-4 pb-2 text-xs text-slate/60">
        Or type a new budget (e.g. &quot;Increase to $80/day&quot;) to get updated recommendations.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4">
        {imageUrls.map((url) => {
          const isSelected = selected.has(url);
          return (
            <button
              key={url}
              type="button"
              onClick={() => toggle(url)}
              disabled={disabled}
              className={`
                relative aspect-square rounded-lg border-2 overflow-hidden
                transition-all
                ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-plum/50"}
                ${isSelected ? "border-plum ring-2 ring-plum/30" : "border-slate/20"}
              `}
            >
              <img
                src={url}
                alt="Product"
                className="w-full h-full object-cover"
              />
              {isSelected && (
                <span
                  className="absolute top-2 right-2 w-6 h-6 rounded-full bg-plum flex items-center justify-center"
                  aria-hidden
                >
                  <CheckIcon className="w-4 h-4 text-paper" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="px-4 pb-4">
        <Button
          variant="primary"
          size="sm"
          onClick={handleContinue}
          disabled={disabled || selected.size === 0}
        >
          Continue with {selected.size} selected
        </Button>
      </div>
    </div>
  );
}
