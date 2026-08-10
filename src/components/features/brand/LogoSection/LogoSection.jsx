"use client";

import { useState } from "react";
import useSWR from "swr";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useLogoUpload } from "./useLogoUpload";
import LogoPreview from "./LogoPreview";
import DeleteLogoModal from "./DeleteLogoModal";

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
  const { fileInputRef, isUploading, isDeleting, uploadLogo, deleteLogo } = useLogoUpload();
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Find the logo asset
  const logo = assets.find((a) => a.is_logo);

  const pickFile = () => fileInputRef.current?.click();

  const handleDelete = async () => {
    await deleteLogo(logo?.id);
    setConfirmDelete(false);
  };

  if (isLoading) {
    return (
      <div>
        <div className="w-32 aspect-square bg-silver/50 rounded-lg animate-pulse" />
        <p className="text-sm text-slate mt-2">Loading...</p>
      </div>
    );
  }

  return (
    <div>
      {logo ? (
        <LogoPreview
          logo={logo}
          isUploading={isUploading}
          hideAssetLink={hideAssetLink}
          onReplace={pickFile}
          onDelete={() => setConfirmDelete(true)}
          onOpenAssets={() => openPanel("assets")}
        />
      ) : (
        <div>
          <div className="w-32 aspect-square bg-silver/30 rounded-lg border-2 border-dashed border-silver flex items-center justify-center">
            <span className="text-slate text-xs">No logo</span>
          </div>
          <p className="text-sm text-slate mt-2">
            Import from your website above or{" "}
            <button
              type="button"
              onClick={pickFile}
              disabled={isUploading}
              className="text-plum hover:underline disabled:opacity-50"
            >
              {isUploading ? "uploading..." : "upload"}
            </button>
          </p>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.webp,.svg"
        onChange={uploadLogo}
        className="sr-only"
      />

      <DeleteLogoModal
        isOpen={confirmDelete}
        fileName={logo?.file_name}
        isDeleting={isDeleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
