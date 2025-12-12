"use client";

import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { GradientTile } from "@/components/ui";
import { UploadZone } from "./UploadZone";

export function AssetsUploadArea({ onFileChange, fileInputRef, isUploading }) {
  return (
    <GradientTile opacity={60} hoverEffect className="p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-silver/50 flex items-center justify-center">
            <CloudArrowUpIcon className="w-6 h-6 text-slate" />
          </div>
          <div>
            <p className="text-sm font-medium text-ink">
              Drop files here or click to upload
            </p>
            <p className="text-xs text-slate mt-0.5">
              Images and documents up to 10MB
            </p>
          </div>
        </div>
        <UploadZone
          onFileChange={onFileChange}
          fileInputRef={fileInputRef}
          isUploading={isUploading}
        />
      </div>
    </GradientTile>
  );
}
