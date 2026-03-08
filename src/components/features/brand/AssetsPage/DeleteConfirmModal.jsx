"use client";

import { useState } from "react";
import Modal from "@/components/ui/Modal/Modal";

const SKIP_DELETE_CONFIRM_KEY = "blot_skip_delete_confirm";

export function getSkipDeleteConfirm() {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(SKIP_DELETE_CONFIRM_KEY) === "true";
}

export function setSkipDeleteConfirm(value) {
  localStorage.setItem(SKIP_DELETE_CONFIRM_KEY, value ? "true" : "false");
}

export function DeleteConfirmModal({ isOpen, assetName, onConfirm, onCancel }) {
  const [dontAskAgain, setDontAskAgain] = useState(false);

  const handleConfirm = () => {
    if (dontAskAgain) setSkipDeleteConfirm(true);
    onConfirm();
  };

  return (
    <Modal isOpen={isOpen} onClose={onCancel} title="Delete asset">
      <p className="text-sm text-slate mb-5">
        Are you sure you want to delete <span className="font-medium text-ink">&ldquo;{assetName}&rdquo;</span>? This action cannot be undone.
      </p>

      <label className="flex items-center gap-2 mb-5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={dontAskAgain}
          onChange={(e) => setDontAskAgain(e.target.checked)}
          className="w-4 h-4 rounded border-silver text-plum focus:ring-plum/30 cursor-pointer"
        />
        <span className="text-xs text-slate">Don&apos;t ask me again</span>
      </label>

      <div className="flex justify-end gap-3">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm text-slate hover:text-ink transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleConfirm}
          className="px-4 py-2 text-sm bg-apricot/10 text-apricot hover:bg-apricot/20 rounded-lg font-medium transition-colors"
        >
          Delete
        </button>
      </div>
    </Modal>
  );
}
