"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { PageTransition, LoadingPlaceholder } from "@/components/ui";
import { useAd } from "@/hooks";
import { AdEditor } from "@/components/features/ads";

/**
 * Edit page for an existing ad from the gallery
 */
export default function AdEditPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id;
  const { ad, isLoading, error } = useAd(id);
  const [initDone, setInitDone] = useState(false);

  // Initialize layers (base image) when ad loads—required for the editor
  useEffect(() => {
    if (!ad?.id || initDone) return;

    let cancelled = false;

    fetch(`/api/ads/${ad.id}/layers/init`, { method: "POST" })
      .then((res) => res.json())
      .then(() => {
        if (!cancelled) setInitDone(true);
      })
      .catch(() => {
        if (!cancelled) setInitDone(true);
      });

    return () => {
      cancelled = true;
    };
  }, [ad?.id, initDone]);

  const handleBack = () => router.push("/ads/gallery");

  if (!id) {
    router.replace("/ads/gallery");
    return null;
  }

  if (isLoading || !initDone) {
    return (
      <PageTransition>
        <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
          <LoadingPlaceholder text="Loading editor..." />
        </div>
      </PageTransition>
    );
  }

  if (error || !ad) {
    return (
      <PageTransition>
        <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
          <p className="text-apricot-deep">{error || "Ad not found"}</p>
          <button
            onClick={handleBack}
            className="mt-4 text-ink hover:underline"
          >
            ← Back to Gallery
          </button>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
        <AdEditor ad={ad} onBack={handleBack} />
      </div>
    </PageTransition>
  );
}
