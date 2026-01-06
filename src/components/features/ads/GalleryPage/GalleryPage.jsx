"use client";

import { useRouter } from "next/navigation";
import { PageTransition, GradientTile } from "@/components/ui";
import AdGallery from "../AdGallery";

/**
 * Page showing all user's generated ads
 */
export default function GalleryPage() {
  const router = useRouter();

  const handleEditAd = (ad) => {
    // Navigate to generator page with ad ID for editing
    router.push(`/ads/generator?edit=${ad.id}`);
  };

  return (
    <PageTransition>
      <div className="max-w-7xl mx-auto px-4 pt-24 pb-12">
        {/* Header */}
        <header className="mb-8">
          <h1 className="text-2xl font-semibold text-ink">My Ads</h1>
          <p className="text-slate mt-1">
            View and manage your generated ads
          </p>
        </header>

        {/* Gallery */}
        <GradientTile className="p-6">
          <AdGallery onEditAd={handleEditAd} />
        </GradientTile>
      </div>
    </PageTransition>
  );
}
