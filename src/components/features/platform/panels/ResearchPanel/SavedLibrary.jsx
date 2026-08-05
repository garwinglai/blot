"use client";

import { useState } from "react";
import { BookmarkIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import CompetitorAdCard from "./CompetitorAdCard";
import PlatformIcon from "./PlatformIcon";
import DeleteSavedAdModal from "./DeleteSavedAdModal";

// Once the user opts out of the confirm, deleting is immediate. Same convention
// as the chat library and product panel skip-confirm keys.
const SKIP_CONFIRM_KEY = "blot-research-saved-delete-skip-confirm";

// The library holds saved competitor ads. Filtering happens upstream.
export default function SavedLibrary({ rows, onUnsave, onOpenAd }) {
  const [pendingRow, setPendingRow] = useState(null);
  const [dontAskAgain, setDontAskAgain] = useState(false);

  const requestDelete = (row) => {
    try {
      if (localStorage.getItem(SKIP_CONFIRM_KEY) === "true") {
        onUnsave(row.id);
        return;
      }
    } catch (_) {}
    setDontAskAgain(false);
    setPendingRow(row);
  };

  const confirmDelete = () => {
    if (!pendingRow) return;
    try {
      if (dontAskAgain) localStorage.setItem(SKIP_CONFIRM_KEY, "true");
    } catch (_) {}
    onUnsave(pendingRow.id);
    setPendingRow(null);
  };

  if (!rows.length) {
    return (
      <EmptyState
        icon={<BookmarkIcon className="w-10 h-10" />}
        title="No saved ads yet"
        description="Save ads from Search to keep them here for later."
      />
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-col">
            <div className="flex items-center gap-1.5 mb-1.5 px-0.5 text-xs font-medium text-slate">
              <PlatformIcon platform="facebook" className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Facebook ad</span>
            </div>
            <CompetitorAdCard
              ad={row.ad_data}
              saved
              onUnsave={() => onUnsave(row.id)}
              onOpen={() => onOpenAd(row.ad_data)}
              onDelete={() => requestDelete(row)}
            />
          </div>
        ))}
      </div>

      <DeleteSavedAdModal
        isOpen={!!pendingRow}
        brandName={pendingRow?.ad_data?.page_name}
        dontAskAgain={dontAskAgain}
        onDontAskAgainChange={setDontAskAgain}
        onConfirm={confirmDelete}
        onCancel={() => setPendingRow(null)}
      />
    </>
  );
}
