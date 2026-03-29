"use client";

import { motion } from "motion/react";
import { PromptCards, getContextualSuggestions } from "@/components/features/home/PromptCards";

export default function WelcomeMessage({ userName, integrations, brandKit, onAutoSubmit }) {
  const firstName = userName?.split(" ")[0] || "there";
  const cards = getContextualSuggestions(integrations, "idle");

  const logoUrl = brandKit?.logo_url || null;
  const rawColors = brandKit?.colors || brandKit?.brand_colors || [];
  const displayColors = (Array.isArray(rawColors) ? rawColors : []).slice(0, 4);
  const hasBrandData = logoUrl || displayColors.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="mb-8"
    >
      <p className="text-lg text-slate font-light text-left mb-2">
        Welcome to Blot, {firstName}!
      </p>

      {hasBrandData && (
        <div className="flex items-center gap-2 mb-6">
          {logoUrl && (
            <img
              src={logoUrl}
              alt="Logo"
              className="w-6 h-6 rounded object-contain"
              onError={(e) => { e.target.style.display = "none"; }}
            />
          )}
          {displayColors.map((color, i) => (
            <span
              key={i}
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: color.hex || color }}
            />
          ))}
        </div>
      )}

      <PromptCards cards={cards} onAutoSubmit={onAutoSubmit} />
    </motion.div>
  );
}
