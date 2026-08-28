"use client";

import { Modal } from "@/components/ui/Modal";

export default function InstagramConnectedModal({ isOpen, onClose, onGoToResearch, account }) {
  const username = account?.username;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Instagram connected" maxWidth="max-w-md">
      <div className="space-y-6">
        <p className="text-sm text-slate leading-relaxed">
          {username ? (
            <>
              Connected as <span className="text-ink font-medium">{username}</span>. Your posts and their engagement are ready for Blot to analyze.
            </>
          ) : (
            "Your posts and their engagement are ready for Blot to analyze."
          )}
        </p>
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-sm text-slate hover:text-ink transition-colors"
          >
            Done
          </button>
          <button
            type="button"
            onClick={onGoToResearch}
            className="px-4 py-2 text-sm font-medium text-on-plum bg-plum rounded-lg hover:bg-plum/90 transition-colors"
          >
            View posts
          </button>
        </div>
      </div>
    </Modal>
  );
}
