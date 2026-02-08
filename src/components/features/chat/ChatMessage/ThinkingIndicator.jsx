"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronUpIcon } from "@heroicons/react/24/outline";

export default function ThinkingIndicator({ step, content }) {
  const [expanded, setExpanded] = useState(true);
  const scrollRef = useRef(null);
  const hasContent = content && content.length > 0;

  // Auto-scroll to bottom as thinking streams in
  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [content, expanded]);

  return (
    <div className="py-3">
      {/* Header row: dots + label/toggle */}
      <div className="flex items-center gap-3">
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-plum"
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.1, 0.8] }}
              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: "easeInOut" }}
            />
          ))}
        </div>

        {hasContent ? (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 text-xs text-plum hover:text-plum/80 transition-colors"
          >
            <span>Thinking</span>
            <ChevronUpIcon className={`w-3 h-3 transition-transform ${expanded ? "" : "rotate-180"}`} />
          </button>
        ) : (
          <AnimatePresence mode="wait">
            {step && (
              <motion.span
                key={step}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 0.6, x: 0 }}
                exit={{ opacity: 0, x: 4 }}
                transition={{ duration: 0.2 }}
                className="text-xs text-plum"
              >
                {step}
              </motion.span>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* Expandable thinking content */}
      <AnimatePresence>
        {hasContent && expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div
              ref={scrollRef}
              className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-silver/20 border border-silver/30 px-3 py-2 text-xs text-slate/70 leading-relaxed whitespace-pre-wrap"
            >
              {content}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
