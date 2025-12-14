"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon, TrashIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";

const GLOW_COLORS = ["#795da5", "#bba8cF", "#F4A798", "#795da5"];

export default function HomeChatLibrary({
  isOpen,
  onClose,
  conversations = [],
  onSelect,
  onDelete,
}) {
  // Toggle overlay-active class on body to dim nav glow effects
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add("overlay-active");
    } else {
      document.body.classList.remove("overlay-active");
    }
    return () => {
      document.body.classList.remove("overlay-active");
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-ink/50 z-[60] flex items-start justify-start pt-20 pb-4 px-4"
        onClick={onClose}
      >
        {/* Pane container with glow border */}
        <motion.div
          initial={{ x: "-100%", opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "-100%", opacity: 0 }}
          transition={{ type: "spring", damping: 25 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-sm h-[calc(100%-2rem)] flex flex-col"
        >
          {/* Glow effect border */}
          <div className="absolute -inset-[1px] rounded-xl overflow-hidden">
            <GlowEffect
              colors={GLOW_COLORS}
              mode="rotate"
              blur="softest"
              duration={5}
            />
          </div>

          {/* Inner content */}
          <div className="relative bg-paper rounded-xl h-full flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate/20">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-medium text-ink">
                    Previous Conversations
                  </h2>
                  <p className="text-sm text-slate mt-0.5">
                    Pick up where you left off
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="text-slate hover:text-ink transition-colors p-1"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Conversation list */}
            <div className="overflow-y-auto flex-1 px-3 pb-4">
              {conversations.length === 0 ? (
                <p className="text-center text-slate py-8">
                  No conversations yet. Start chatting!
                </p>
              ) : (
                <div className="space-y-1">
                  {conversations.map((conv) => (
                    <motion.div
                      key={conv.id}
                      className="group flex items-center gap-2 px-3 py-3 rounded-lg cursor-pointer transition-colors"
                      whileHover={{ backgroundColor: "rgba(0, 0, 0, 0.04)", x: 4 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => onSelect(conv.id)}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-ink truncate">
                          {conv.title || "Untitled conversation"}
                        </p>
                        <p className="text-xs text-slate mt-0.5">
                          {formatDate(conv.updated_at)}
                        </p>
                      </div>
                      {onDelete && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(conv.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1.5 text-slate hover:text-red-500 transition-all"
                          aria-label="Delete conversation"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
