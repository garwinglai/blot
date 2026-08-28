"use client";

import { useAds, useAd } from "@/hooks";
import { LoadingPlaceholder } from "@/components/ui";
import AdCard from "./AdCard";

/**
 * Gallery grid showing all user's generated ads
 */
export default function AdGallery({ onEditAd }) {
  const { ads, isLoading, error, refetch } = useAds({ limit: 50 });

  const handleDelete = async (adId) => {
    try {
      const response = await fetch(`/api/ads/${adId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete ad");
      }

      refetch();
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const handleDownload = (ad) => {
    const link = document.createElement("a");
    link.href = ad.image_url;
    link.download = `ad-${ad.id}.png`;
    link.target = "_blank";
    link.click();
  };

  if (isLoading) {
    return <LoadingPlaceholder text="Loading your ads..." />;
  }

  if (error) {
    return (
      <div className="text-center py-12 text-apricot-deep">
        Failed to load ads: {error}
      </div>
    );
  }

  if (ads.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-slate">No ads yet. Create your first ad!</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {ads.map((ad) => (
        <AdCard
          key={ad.id}
          ad={ad}
          onEdit={onEditAd}
          onDelete={handleDelete}
          onDownload={handleDownload}
        />
      ))}
    </div>
  );
}
