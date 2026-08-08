"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import { useSaveAdToLibrary } from "./useSaveAdToLibrary";

const LABEL = {
  checking: "Save Image to Library",
  idle: "Save Image to Library",
  saving: "Saving",
  saved: "Saved to Library",
  exists: "Already in Library",
  error: "Try again",
};

const HINT = {
  saved: "Find it under Brand, Assets.",
  exists: "Find it under Brand, Assets.",
};

// Footer control for the ad preview modal. Done states stay on screen rather
// than reverting, so the user can see the save landed before closing.
export default function SaveToLibraryButton({ imageUrl, fileName }) {
  const { status, error, save } = useSaveAdToLibrary({ imageUrl, fileName });
  const isDone = status === "saved" || status === "exists";

  if (!imageUrl) return null;

  return (
    <div className="flex items-center justify-between gap-4">
      <p className="text-xs text-slate min-w-0">
        {error
          ? <span className="text-apricot">{error}</span>
          : HINT[status] || "Keeps a copy you can reuse in new ads."}
      </p>
      <Button
        variant={isDone ? "ghost" : "primary"}
        size="sm"
        onClick={save}
        loading={status === "saving" || status === "checking"}
        disabled={isDone}
        className="shrink-0"
      >
        {isDone && <CheckIcon className="w-4 h-4 mr-1.5" />}
        {LABEL[status]}
      </Button>
    </div>
  );
}
