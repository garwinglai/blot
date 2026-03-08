"use client";

import { useState, useCallback } from "react";
import { TrashIcon, ArrowDownTrayIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { Modal, Button } from "@/components/ui";

const DELETE_SKIP_KEY = "blot_workspace_delete_skip_confirm";
const SAVE_SKIP_KEY = "blot_workspace_save_skip_confirm";

function getSkip(key) {
  try { return localStorage.getItem(key) === "true"; } catch { return false; }
}

function setSkip(key) {
  try { localStorage.setItem(key, "true"); } catch {}
}

export default function WorkspaceImageActions({ image, onDelete, onSave, isSaved }) {
  const [showDelete, setShowDelete] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [dontAskDelete, setDontAskDelete] = useState(false);
  const [dontAskSave, setDontAskSave] = useState(false);

  const handleDeleteClick = useCallback((e) => {
    e.stopPropagation();
    if (getSkip(DELETE_SKIP_KEY)) { onDelete(image.id); return; }
    setShowDelete(true);
    setDontAskDelete(false);
  }, [image.id, onDelete]);

  const handleSaveClick = useCallback((e) => {
    e.stopPropagation();
    if (isSaved) return;
    if (getSkip(SAVE_SKIP_KEY)) { onSave(image); return; }
    setShowSave(true);
    setDontAskSave(false);
  }, [image, onSave, isSaved]);

  const confirmDelete = useCallback(() => {
    if (dontAskDelete) setSkip(DELETE_SKIP_KEY);
    setShowDelete(false);
    onDelete(image.id);
  }, [dontAskDelete, image.id, onDelete]);

  const confirmSave = useCallback(() => {
    if (dontAskSave) setSkip(SAVE_SKIP_KEY);
    setShowSave(false);
    onSave(image);
  }, [dontAskSave, image, onSave]);

  return (
    <>
      <div className="absolute bottom-3 left-3 right-3 flex justify-between items-end pointer-events-none z-10">
        {/* Save button */}
        <button
          type="button"
          onClick={isSaved ? undefined : handleSaveClick}
          className={`pointer-events-auto p-2 rounded-lg shadow-sm transition-colors ${
            isSaved
              ? "bg-emerald-500/90 text-white cursor-default"
              : "bg-white/90 text-slate hover:bg-plum hover:text-paper"
          }`}
          aria-label={isSaved ? "Saved to assets" : "Save to assets"}
        >
          {isSaved ? (
            <CheckCircleIcon className="w-4 h-4" />
          ) : (
            <ArrowDownTrayIcon className="w-4 h-4" />
          )}
        </button>

        {/* Delete button */}
        <button
          type="button"
          onClick={handleDeleteClick}
          className="pointer-events-auto p-2 rounded-lg bg-white/90 text-slate hover:bg-apricot hover:text-paper shadow-sm transition-colors"
          aria-label="Delete image"
        >
          <TrashIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Delete confirmation */}
      <Modal isOpen={showDelete} onClose={() => setShowDelete(false)} title="Delete image?" showCloseButton darkBackdrop maxWidth="max-w-sm">
        <p className="text-slate mb-4">
          Remove this image from your workspace? This cannot be undone.
        </p>
        <label className="flex items-center gap-2 mb-6 text-sm text-ink">
          <input type="checkbox" checked={dontAskDelete} onChange={(e) => setDontAskDelete(e.target.checked)} className="rounded border-slate/40 text-plum focus:ring-plum" />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => setShowDelete(false)}>Cancel</Button>
          <Button variant="danger" onClick={confirmDelete}>Delete</Button>
        </div>
      </Modal>

      {/* Save confirmation */}
      <Modal isOpen={showSave} onClose={() => setShowSave(false)} title="Save to assets?" showCloseButton darkBackdrop maxWidth="max-w-sm">
        <p className="text-slate mb-4">
          Save this image to your brand assets?
        </p>
        <label className="flex items-center gap-2 mb-6 text-sm text-ink">
          <input type="checkbox" checked={dontAskSave} onChange={(e) => setDontAskSave(e.target.checked)} className="rounded border-slate/40 text-plum focus:ring-plum" />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => setShowSave(false)}>Cancel</Button>
          <Button variant="primary" onClick={confirmSave}>Save</Button>
        </div>
      </Modal>
    </>
  );
}
