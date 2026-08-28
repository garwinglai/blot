"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import CanvaConflictContent from "./CanvaConflictContent";
import IntegrationConnectedContent from "../IntegrationConnectedContent";

export default function CanvaSyncModal({ isOpen, onClose, canvaSync, onGoToAssets, onReconnect }) {
  const { status, error, needsReconnect, conflict, startSync, resolveConflict, armResync } = canvaSync;
  const [resolved, setResolved] = useState(false);

  // Arm the resume, then hand off to the existing Settings OAuth popup. On
  // success its message handler calls setConnected, which resumes the sync.
  const handleReconnect = () => {
    armResync();
    onReconnect?.();
  };

  const showSuccess = status === "done" && (resolved || !conflict);

  const title = status === "syncing"
    ? "Importing from Canva"
    : status === "error"
      ? "Import issue"
      : showSuccess
        ? "Canva connected"
        : conflict
          ? "Brand data conflict"
          : "Canva import complete";

  return (
    <Modal isOpen={isOpen} onClose={status === "syncing" ? undefined : onClose} title={title} maxWidth="max-w-lg">
      {status === "syncing" && (
        <div className="flex items-center gap-3 py-4">
          <div className="w-5 h-5 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate">Fetching brand data from Canva...</span>
        </div>
      )}

      {status === "done" && conflict && !resolved && (
        <CanvaConflictContent conflict={conflict} onResolve={resolveConflict} onResolved={() => setResolved(true)} />
      )}

      {showSuccess && (
        <IntegrationConnectedContent
          name="Canva"
          subtitle="Upload your assets in the Asset panel"
          onGoToAssets={onGoToAssets}
          onClose={onClose}
        />
      )}

      {status === "no_brand_kit" && (
        <div className="space-y-4">
          <p className="text-sm text-slate">No brand kit found in your Canva account. You can create one in Canva and sync later.</p>
          <button onClick={onClose} className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium transition-colors">
            Close
          </button>
        </div>
      )}

      {status === "error" && (
        <div className="space-y-3">
          <p className="text-sm text-slate">{error || "Could not import Canva data."}</p>
          <div className="flex gap-3">
            <button
              onClick={needsReconnect ? handleReconnect : startSync}
              className="px-4 py-2 bg-plum text-on-plum rounded-lg hover:bg-plum/90 text-sm font-medium transition-colors"
            >
              {needsReconnect ? "Reconnect Canva" : "Retry"}
            </button>
            <button onClick={onClose} className="px-4 py-2 text-slate hover:text-ink text-sm font-medium transition-colors">
              Skip
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
