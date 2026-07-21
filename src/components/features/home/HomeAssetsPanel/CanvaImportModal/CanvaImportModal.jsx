"use client";

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import DesignGrid from "@/components/features/onboarding/OnboardingFlow/steps/DesignGrid";
import useCanvaImport from "@/hooks/assets/useCanvaImport";
import useOAuthReconnect from "@/hooks/integrations/useOAuthReconnect";

export default function CanvaImportModal({ isOpen, onClose }) {
  const { status, designs, importResult, error, needsConnect, browse, importDesigns, reset } = useCanvaImport();
  const [selectedIds, setSelectedIds] = useState([]);

  // Reconnect in a popup, then resume the browse the user came here for.
  const { reconnect, reconnecting } = useOAuthReconnect({
    platform: "canva",
    onSuccess: () => browse(),
  });

  useEffect(() => {
    if (isOpen && status === "idle") browse();
  }, [isOpen, status, browse]);

  const handleClose = () => {
    reset();
    setSelectedIds([]);
    onClose();
  };

  const handleToggle = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleImport = () => {
    const titleMap = {};
    for (const id of selectedIds) {
      titleMap[id] = designs.find((d) => d.id === id)?.title || "Design";
    }
    importDesigns(selectedIds, titleMap);
  };

  const title = status === "done"
    ? "Import complete"
    : status === "importing"
      ? "Importing designs..."
      : "Import from Canva";

  return (
    <Modal isOpen={isOpen} onClose={status === "importing" ? undefined : handleClose} title={title} maxWidth="max-w-lg">
      {status === "loading" && (
        <div className="flex items-center gap-3 py-6">
          <div className="w-5 h-5 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate">Loading Canva designs...</span>
        </div>
      )}

      {status === "selecting" && designs.length === 0 && (
        <p className="text-sm text-slate py-4">No designs found in your Canva account.</p>
      )}

      {status === "selecting" && designs.length > 0 && (
        <div className="space-y-4">
          <DesignGrid designs={designs} selectedIds={selectedIds} onToggle={handleToggle} />
          <button
            onClick={handleImport}
            disabled={selectedIds.length === 0}
            className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Import {selectedIds.length > 0 ? `${selectedIds.length} design${selectedIds.length > 1 ? "s" : ""}` : "Selected"}
          </button>
        </div>
      )}

      {status === "importing" && (
        <div className="flex items-center gap-3 py-6">
          <div className="w-5 h-5 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-slate">Exporting designs... this may take a moment</span>
        </div>
      )}

      {status === "done" && (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <span className="text-sm text-emerald-700">
              Imported {importResult?.imported || 0} design{importResult?.imported !== 1 ? "s" : ""}
              {importResult?.failed > 0 && ` (${importResult.failed} failed)`}
            </span>
          </div>
          <button onClick={handleClose} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
            Done
          </button>
        </div>
      )}

      {status === "error" && (
        <div className="space-y-4">
          <p className="text-sm text-slate">{error}</p>
          <div className="flex items-center gap-2">
            {needsConnect ? (
              <button
                onClick={reconnect}
                disabled={reconnecting}
                className="px-4 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium text-sm transition-colors disabled:opacity-60"
              >
                {reconnecting
                  ? "Waiting for Canva..."
                  : needsConnect === "reconnect" ? "Reconnect Canva" : "Connect Canva"}
              </button>
            ) : (
              <button
                onClick={browse}
                className="px-4 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium text-sm transition-colors"
              >
                Try again
              </button>
            )}
            <button onClick={handleClose} className="px-4 py-2 text-slate hover:text-ink text-sm font-medium transition-colors">
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
