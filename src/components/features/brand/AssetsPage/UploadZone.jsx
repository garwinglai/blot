"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf";

export function UploadZone({ onUpload, onFileChange, fileInputRef, isUploading }) {
  return (
    <>
      <Button onClick={onUpload} disabled={isUploading}>
        {isUploading ? (
          <>
            <span className="w-4 h-4 border-2 border-paper/30 border-t-paper rounded-full animate-spin mr-2" />
            Uploading...
          </>
        ) : (
          <>
            <PlusIcon className="w-4 h-4 mr-2" />
            Upload
          </>
        )}
      </Button>
      <input
        type="file"
        ref={fileInputRef}
        onChange={onFileChange}
        accept={ACCEPTED_TYPES}
        className="hidden"
      />
    </>
  );
}
