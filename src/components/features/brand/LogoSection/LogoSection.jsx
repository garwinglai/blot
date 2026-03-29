"use client";

import useSWR from "swr";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useLogoUpload } from "./useLogoUpload";

// Fetcher for SWR - same key as useAssets for cache sharing
const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

export function LogoSection({ hideAssetLink } = {}) {
  const { data: assets = [], isLoading } = useSWR("assets", fetchAssets, {
    revalidateOnFocus: false,
  });
  const { openPanel } = useWorkspace();
  const { fileInputRef, isUploading, uploadLogo } = useLogoUpload();

  // Find the logo asset
  const logo = assets.find((a) => a.is_logo);

  if (isLoading) {
    return (
      <div>
        <div className="w-32 aspect-square bg-silver/50 rounded-lg animate-pulse" />
        <p className="text-sm text-slate mt-2">Loading...</p>
      </div>
    );
  }

  if (!logo) {
    return (
      <div>
        <div className="w-32 aspect-square bg-silver/30 rounded-lg border-2 border-dashed border-silver flex items-center justify-center">
          <span className="text-slate text-xs">No logo</span>
        </div>
        <p className="text-sm text-slate mt-2">
          Import from your website above or{" "}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="text-plum hover:underline disabled:opacity-50"
          >
            {isUploading ? "uploading..." : "upload"}
          </button>
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.gif,.webp,.svg"
          onChange={uploadLogo}
          className="sr-only"
        />
      </div>
    );
  }

  return (
    <div>
      <div className="w-32 aspect-square bg-silver/30 rounded-lg overflow-hidden flex items-center justify-center p-4">
        <img
          src={logo.url}
          alt={logo.file_name}
          className="w-full h-full object-contain"
        />
      </div>
      <p className="text-sm font-medium text-ink mt-2">{logo.file_name}</p>
      {!hideAssetLink && (
        <button
          type="button"
          onClick={() => openPanel("assets")}
          className="text-xs text-slate hover:text-plum"
        >
          View in Assets →
        </button>
      )}
    </div>
  );
}
