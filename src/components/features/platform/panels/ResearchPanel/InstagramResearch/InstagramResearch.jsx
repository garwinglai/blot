"use client";

import { useState } from "react";
import Image from "next/image";
import { useIntegrations } from "@/hooks";
import { useInstagramMedia } from "@/hooks/integrations/useInstagramMedia";
import { useInstagramConnect } from "@/hooks/integrations/useInstagramConnect";
import InstagramMediaCard from "./InstagramMediaCard";

export default function InstagramResearch() {
  const { integrations, refetch } = useIntegrations();
  const connected = integrations.some((i) => i.platform === "instagram");

  const [connectError, setConnectError] = useState(null);
  const { connect } = useInstagramConnect({
    onConnected: () => { setConnectError(null); refetch(); },
    onError: (msg) => setConnectError(msg),
  });

  const { media, loading, fetchError } = useInstagramMedia(connected);

  if (!connected) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-6">
        <div className="w-20 h-20 mb-6 opacity-90">
          <Image src="/logo/primary.svg" alt="Blot" width={80} height={80} className="w-full h-full" />
        </div>
        <h3 className="text-base font-medium text-ink mb-1.5">Connect Instagram</h3>
        <p className="text-sm text-slate max-w-sm leading-relaxed mb-6">
          Connect your Instagram account so Blot can analyze your posts and find which reels are worth promoting.
        </p>
        <button
          type="button"
          onClick={connect}
          className="px-4 py-2 text-sm font-medium text-white bg-plum rounded-lg hover:bg-plum/90 transition-colors"
        >
          Connect Instagram
        </button>
        {connectError && (
          <p className="text-xs text-red-600 max-w-sm mt-3 leading-relaxed">{connectError}</p>
        )}
      </div>
    );
  }

  if (loading && media.length === 0) {
    return <p className="text-sm text-slate/65 text-center mt-8">Loading your posts…</p>;
  }

  if (fetchError && media.length === 0) {
    return <p className="text-sm text-slate/65 text-center mt-8 px-4">Couldn&apos;t load posts: {fetchError}</p>;
  }

  if (media.length === 0) {
    return <p className="text-sm text-slate/65 text-center mt-8">No posts found on this account yet.</p>;
  }

  return (
    <>
      <p className="text-xs text-slate/65 leading-relaxed mb-3 px-1">
        Blot can find your top posts. Ask Blot in chat to analyze these and recommend which reels to promote or scale with ads.
      </p>
      <div className="grid grid-cols-1 @min-[360px]:grid-cols-2 @min-[520px]:grid-cols-3 @min-[860px]:grid-cols-4 gap-3">
        {media.map((post) => (
          <InstagramMediaCard key={post.id} post={post} />
        ))}
      </div>
    </>
  );
}
