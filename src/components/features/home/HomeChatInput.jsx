"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";

// Brand colors: plum, grape, apricot
const GLOW_COLORS = ["#795da5", "#bba8cF", "#F4A798", "#795da5"];
const BUBBLE_RADIUS = "12px 12px 12px 0";

export default function HomeChatInput({ onSubmit }) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true);

      // Wait for depress animation, then clear and callback
      setTimeout(() => {
        onSubmit?.(value);
        setValue("");
        setIsSubmitting(false);
      }, 150);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="relative">
      {/* Glow effect behind the chat bubble */}
      <motion.div
        className="absolute inset-0"
        animate={{ scale: isSubmitting ? 0.98 : 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        style={{ borderRadius: BUBBLE_RADIUS }}
      >
        <GlowEffect
          colors={GLOW_COLORS}
          mode="rotate"
          blur="medium"
          duration={5}
          style={{ borderRadius: BUBBLE_RADIUS }}
        />
      </motion.div>

      {/* Chat bubble */}
      <motion.div
        className="relative bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate"
        animate={{ scale: isSubmitting ? 0.98 : 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        style={{ borderRadius: BUBBLE_RADIUS }}
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything..."
          className="w-full bg-transparent text-paper text-lg outline-none border-none placeholder:text-slate"
          style={{ caretColor: "#faf8f5" }}
        />

        <div className="flex items-center justify-end mt-4">
          <button
            onClick={handleSubmit}
            disabled={!value.trim()}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink transition-opacity hover:opacity-90 disabled:opacity-50"
            aria-label="Submit"
          >
            <ArrowUpIcon className="w-5 h-5" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
