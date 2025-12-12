"use client";

import { useId } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";

const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf";

export function UploadZone({ onFileChange, fileInputRef, isUploading }) {
  const inputId = useId();

  return (
    <>
      <label
        htmlFor={inputId}
        className={`
          inline-flex items-center justify-center whitespace-nowrap font-medium transition-all rounded-md
          px-4 py-2 text-base cursor-pointer select-none
          ${isUploading
            ? "bg-plum/50 text-paper cursor-not-allowed"
            : "bg-plum text-paper hover:bg-plum/90 active:scale-95 active:bg-plum/80"
          }
        `}
      >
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
      </label>
      <input
        id={inputId}
        type="file"
        ref={fileInputRef}
        onChange={onFileChange}
        accept={ACCEPTED_TYPES}
        disabled={isUploading}
        className="sr-only"
      />
    </>
  );
}
