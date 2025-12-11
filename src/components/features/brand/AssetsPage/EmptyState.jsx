"use client";

import { FolderIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";

export function EmptyState({ onUpload }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-full bg-silver flex items-center justify-center mb-6">
        <FolderIcon className="w-8 h-8 text-slate" />
      </div>
      <h3 className="text-xl font-medium text-ink mb-2">No assets yet</h3>
      <p className="text-slate mb-8 max-w-sm">
        Upload images and documents to build your brand asset library
      </p>
      <Button onClick={onUpload}>Upload Asset</Button>
    </div>
  );
}
