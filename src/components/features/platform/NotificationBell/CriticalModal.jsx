"use client";

import { Modal } from "@/components/ui";

export default function CriticalModal({ notification, onChat, onResolve, onClose }) {
  if (!notification) return null;

  return (
    <Modal isOpen={!!notification} onClose={onClose} maxWidth="max-w-sm">
      <div>
        <h4 className="text-sm font-medium text-ink mb-2">{notification.title}</h4>
        <p className="text-xs text-slate/70 mb-5">{notification.body}</p>
        <div className="flex gap-2">
          <button
            onClick={onResolve}
            className="flex-1 py-2.5 text-sm text-slate/60 hover:text-ink border border-slate/20 rounded-lg transition-colors"
          >
            I've resolved this
          </button>
          <button
            onClick={() => onChat(notification)}
            className="flex-1 py-2.5 bg-plum text-white text-sm font-medium rounded-lg hover:bg-plum/90 transition-colors"
          >
            Chat about this
          </button>
        </div>
      </div>
    </Modal>
  );
}
