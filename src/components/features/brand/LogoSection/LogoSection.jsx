"use client";

import Link from "next/link";
import useSWR from "swr";

// Fetcher for SWR - same key as useAssets for cache sharing
const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

export function LogoSection() {
  // Use SWR with same "assets" key so cache is shared with useAssets
  // This means when useImportBrand calls mutate("assets"), this updates too
  const { data: assets = [], isLoading } = useSWR("assets", fetchAssets, {
    revalidateOnFocus: false,
  });

  // Find the logo asset
  const logo = assets.find((a) => a.is_logo);

  if (isLoading) {
    return (
      <div className="flex items-center gap-4">
        <div className="w-20 h-20 bg-silver/50 rounded-lg animate-pulse" />
        <p className="text-sm text-slate">Loading...</p>
      </div>
    );
  }

  if (!logo) {
    return (
      <div className="flex items-center gap-4">
        <div className="w-20 h-20 bg-silver/30 rounded-lg border-2 border-dashed border-silver flex items-center justify-center">
          <span className="text-slate text-xs">No logo</span>
        </div>
        <p className="text-sm text-slate">
          Import from your website above or{" "}
          <Link href="/settings?tab=assets" className="text-plum hover:underline">
            upload in Assets
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4">
      <div className="w-20 h-20 bg-silver/30 rounded-lg overflow-hidden flex items-center justify-center">
        <img
          src={logo.url}
          alt={logo.file_name}
          className="max-w-full max-h-full object-contain"
        />
      </div>
      <div>
        <p className="text-sm font-medium text-ink">{logo.file_name}</p>
        <Link
          href="/settings?tab=assets"
          className="text-xs text-slate hover:text-plum"
        >
          View in Assets →
        </Link>
      </div>
    </div>
  );
}
