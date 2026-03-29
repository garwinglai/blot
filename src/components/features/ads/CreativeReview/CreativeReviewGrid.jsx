"use client";

import CreativeReviewCard from "./CreativeReviewCard";
import { Button } from "@/components/ui/Button";

export default function CreativeReviewGrid({ creatives, selectedIds, onToggle, onEdit, onGenerateMore, onLaunch }) {
  const selectedSet = new Set(selectedIds || []);
  const selectedCount = selectedSet.size;

  if (!creatives?.length) {
    return (
      <div className="rounded-xl border border-slate/10 bg-slate/5 p-8 text-center">
        <p className="text-sm text-slate mb-3">No creatives yet</p>
        {onGenerateMore && (
          <Button variant="primary" size="sm" onClick={onGenerateMore}>Generate</Button>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {creatives.map((creative) => (
          <CreativeReviewCard
            key={creative.id}
            creative={creative}
            isSelected={selectedSet.has(creative.id)}
            onToggle={onToggle}
            onEdit={onEdit}
          />
        ))}
      </div>
      <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate/10">
        <p className="text-sm text-slate">
          {selectedCount} of {creatives.length} selected
        </p>
        <div className="flex gap-2">
          {onGenerateMore && (
            <Button variant="ghost" size="sm" onClick={onGenerateMore}>Generate more</Button>
          )}
          {onLaunch && (
            <Button variant="primary" size="sm" onClick={onLaunch} disabled={selectedCount === 0}>
              Launch with selected →
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
