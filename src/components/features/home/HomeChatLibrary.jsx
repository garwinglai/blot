"use client";

import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon, TrashIcon } from "@heroicons/react/24/outline";

export default function HomeChatLibrary({
  isOpen,
  onClose,
  conversations = [],
  onSelect,
  onDelete,
}) {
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
        className="fixed inset-0 bg-ink/50 z-50 flex items-end justify-center"
        onClick={onClose}
      >
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 25 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-paper w-full max-w-2xl rounded-t-xl max-h-[70vh] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate/20">
            <h2 className="text-lg font-medium text-ink">
              Previous Conversations
            </h2>
            <button
              onClick={onClose}
              className="text-slate hover:text-ink transition-colors"
            >
              <XMarkIcon className="w-6 h-6" />
            </button>
          </div>

          {/* Conversation list */}
          <div className="overflow-y-auto max-h-[60vh] p-4">
            {conversations.length === 0 ? (
              <p className="text-center text-slate py-8">
                No conversations yet. Start chatting!
              </p>
            ) : (
              <div className="space-y-2">
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className="group flex items-center gap-2 p-4 rounded-lg hover:bg-silver/20 transition-colors border border-slate/20"
                  >
                    <button
                      onClick={() => onSelect(conv.id)}
                      className="flex-1 text-left"
                    >
                      <p className="font-medium text-ink truncate">
                        {conv.title || "Untitled conversation"}
                      </p>
                      <p className="text-sm text-slate mt-1">
                        {formatDate(conv.updated_at)}
                      </p>
                    </button>
                    {onDelete && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-2 text-slate hover:text-red-500 transition-all"
                        aria-label="Delete conversation"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
