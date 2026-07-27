"use client";

import { useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon, TrashIcon, DocumentTextIcon, PencilIcon, CheckIcon, MagnifyingGlassIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { GlowEffect, Modal, Button, LoadingSpinner } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";

const STORAGE_KEY = "blot-chat-library-delete-skip-confirm";

export default function HomeChatLibrary({
  isOpen,
  onClose,
  conversations = [],
  activeConversationId,
  onSelect,
  onDelete,
  onDeleteAll,
  onUpdateTitle,
  isLoading = false,
  isLoadingMore = false,
  hasMore = false,
  onLoadMore,
}) {
  const [conversationToDelete, setConversationToDelete] = useState(null);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");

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

  // Dismiss confirmations and editing when library closes
  useEffect(() => {
    if (!isOpen) {
      setConversationToDelete(null);
      setShowDeleteAllConfirm(false);
      setEditingId(null);
    }
  }, [isOpen]);

  const handleDeleteClick = useCallback(
    (e, convId) => {
      e.stopPropagation();
      try {
        if (localStorage.getItem(STORAGE_KEY) === "true") {
          onDelete?.(convId);
          return;
        }
      } catch (_) {}
      setConversationToDelete(convId);
      setDontAskAgain(false);
    },
    [onDelete]
  );

  const handleConfirmDelete = useCallback(() => {
    if (!conversationToDelete) return;
    try {
      if (dontAskAgain) localStorage.setItem(STORAGE_KEY, "true");
    } catch (_) {}
    onDelete?.(conversationToDelete);
    setConversationToDelete(null);
  }, [conversationToDelete, dontAskAgain, onDelete]);

  const handleCancelDelete = useCallback(() => {
    setConversationToDelete(null);
    setDontAskAgain(false);
  }, []);

  const handleEditClick = useCallback((e, conv) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditValue(conv.title || "");
  }, []);

  const handleEditSave = useCallback((e) => {
    if (e) e.stopPropagation();
    const trimmed = editValue.trim();
    if (trimmed && editingId) {
      onUpdateTitle?.(editingId, trimmed);
    }
    setEditingId(null);
  }, [editingId, editValue, onUpdateTitle]);

  const handleEditKeyDown = useCallback((e) => {
    if (e.key === "Enter") { e.preventDefault(); handleEditSave(); }
    if (e.key === "Escape") { e.stopPropagation(); setEditingId(null); }
  }, [handleEditSave]);

  const handleConfirmDeleteAll = useCallback(async () => {
    setIsDeletingAll(true);
    try {
      await onDeleteAll?.();
      setShowDeleteAllConfirm(false);
      onClose?.();
    } finally {
      setIsDeletingAll(false);
    }
  }, [onDeleteAll, onClose]);

  // Load the next page once the user scrolls within 200px of the bottom. The
  // hook guards against duplicate fetches, so a fast scroll won't over-request.
  const handleScroll = useCallback((e) => {
    if (!hasMore || isLoadingMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
      onLoadMore?.();
    }
  }, [hasMore, isLoadingMore, onLoadMore]);

  if (!isOpen || typeof document === "undefined") return null;

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

    // Compare on calendar days in the user's local zone, not raw 24h spans.
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return `Today @ ${time}`;
    if (diffDays === 1) return `Yesterday @ ${time}`;
    if (diffDays < 7) return `${diffDays} days ago @ ${time}`;
    return `${date.toLocaleDateString()} @ ${time}`;
  };

  // Portal to <body> so the overlay escapes the chat column's stacking context
  // (a `relative z-10` ancestor). Without this, z-[100] is trapped below the
  // root-level sidebar (z-[70]) and bottom dock (z-[90]).
  return createPortal(
    <AnimatePresence>
      <motion.div
        key="library-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-coal/50 z-[100] flex items-start justify-start pt-20 pb-4 px-4"
        onClick={onClose}
      >
        {/* Pane container with glow border */}
        <motion.div
          initial={{ x: "-100%", opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "-100%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 35 }}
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
            <div className="overflow-y-auto flex-1 px-3 pb-4" onScroll={handleScroll}>
              {isLoading && conversations.length === 0 ? (
                <div className="flex flex-col items-center gap-3 pt-12">
                  <LoadingSpinner size="md" />
                  <p className="text-sm text-slate">Loading conversations…</p>
                </div>
              ) : conversations.length === 0 ? (
                <div className="flex flex-col items-center gap-3 pt-12">
                  <Image src="/blottie/coffee.png" alt="Blot" width={80} height={80} className="opacity-60" />
                  <p className="text-sm text-slate">No conversations yet. Start chatting!</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {conversations.map((conv, index) => (
                    <motion.div
                      key={conv.id ?? `conv-${index}`}
                      className={`group flex items-center gap-2 px-3 py-3 rounded-lg transition-colors ${conv.id === activeConversationId ? "bg-slate/10" : ""}`}
                      whileHover={{ backgroundColor: "rgba(0, 0, 0, 0.04)", x: 4 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => editingId !== conv.id && onSelect(conv.id)}
                    >
                      <div className="flex-1 min-w-0">
                        {editingId === conv.id ? (
                          <input
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={handleEditKeyDown}
                            onBlur={handleEditSave}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full font-medium text-ink bg-transparent border-b border-plum/40 outline-none py-0.5 text-sm"
                          />
                        ) : (
                          <p className="font-medium text-ink truncate">
                            {conv.title || "New conversation"}
                          </p>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="text-xs text-slate">
                            {formatDate(conv.updated_at)}
                          </p>
                          {conv.metadata?.active_plan_id && (
                            <DocumentTextIcon className="w-3.5 h-3.5 text-plum/60" title="Has campaign plan" />
                          )}
                          {conv.has_research && (
                            <MagnifyingGlassIcon className="w-3.5 h-3.5 text-plum/60" title="Ran a search" />
                          )}
                          {conv.has_assets && (
                            <PhotoIcon className="w-3.5 h-3.5 text-plum/60" title="Generated an asset" />
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                        {editingId === conv.id ? (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleEditSave(); }}
                            className="p-1.5 rounded bg-white/90 text-plum hover:bg-plum/10 transition-all"
                            aria-label="Save title"
                          >
                            <CheckIcon className="w-4 h-4" />
                          </button>
                        ) : (
                          <>
                            {onUpdateTitle && (
                              <button
                                onClick={(e) => handleEditClick(e, conv)}
                                className="p-1.5 rounded bg-white/90 text-slate hover:bg-plum/10 hover:text-plum transition-all"
                                aria-label="Edit title"
                              >
                                <PencilIcon className="w-4 h-4" />
                              </button>
                            )}
                            {onDelete && (
                              <button
                                onClick={(e) => handleDeleteClick(e, conv.id)}
                                className="p-1.5 rounded bg-white/90 text-slate hover:bg-apricot hover:text-cream transition-all"
                                aria-label="Delete conversation"
                              >
                                <TrashIcon className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </motion.div>
                  ))}
                  {isLoadingMore && (
                    <div className="flex justify-center py-3">
                      <LoadingSpinner size="sm" />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            {onDeleteAll && conversations.length > 0 && (
              <div className="px-5 py-3 border-t border-slate/20">
                <button
                  onClick={() => setShowDeleteAllConfirm(true)}
                  className="flex items-center gap-2 text-sm text-slate hover:text-apricot transition-colors"
                >
                  <TrashIcon className="w-4 h-4" />
                  Delete all conversations
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>

      {/* Delete confirmation modal */}
      <Modal
        key="delete-modal"
        isOpen={!!conversationToDelete}
        onClose={handleCancelDelete}
        title="Delete conversation?"
        showCloseButton
        darkBackdrop
        maxWidth="max-w-sm"
      >
        <p className="text-slate mb-4">
          This cannot be undone. The conversation and its messages will be
          permanently removed.
        </p>
        <label className="flex items-center gap-2 mb-6 text-sm text-ink">
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(e) => setDontAskAgain(e.target.checked)}
            className="rounded border-slate/40 text-plum focus:ring-plum"
          />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={handleCancelDelete}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>

      {/* Delete all confirmation modal */}
      <Modal
        key="delete-all-modal"
        isOpen={showDeleteAllConfirm}
        onClose={() => !isDeletingAll && setShowDeleteAllConfirm(false)}
        title="Delete all conversations?"
        showCloseButton={!isDeletingAll}
        darkBackdrop
        maxWidth="max-w-sm"
      >
        <p className="text-slate mb-6">
          This will permanently delete all your conversations and their messages. This cannot be undone.
        </p>
        <div className="flex gap-3 justify-end">
          <Button
            variant="ghost"
            onClick={() => setShowDeleteAllConfirm(false)}
            disabled={isDeletingAll}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={handleConfirmDeleteAll}
            disabled={isDeletingAll}
          >
            {isDeletingAll ? (
              <span className="flex items-center gap-2">
                <LoadingSpinner size="sm" />
                Deleting…
              </span>
            ) : (
              "Delete All"
            )}
          </Button>
        </div>
      </Modal>
    </AnimatePresence>,
    document.body,
  );
}
