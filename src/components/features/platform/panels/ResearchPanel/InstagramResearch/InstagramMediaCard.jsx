"use client";

import { HeartIcon, ChatBubbleOvalLeftIcon } from "@heroicons/react/24/solid";

function formatCount(n) {
  if (n == null) return "—";
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

export default function InstagramMediaCard({ post }) {
  const thumb = post.thumbnail_url || post.media_url || null;
  const isReel = post.media_product_type === "REELS";

  return (
    <a
      href={post.permalink}
      target="_blank"
      rel="noopener noreferrer"
      className="group block rounded-lg overflow-hidden border border-slate/15 bg-paper hover:border-slate/30 transition-colors"
    >
      <div className="relative aspect-square bg-slate/8">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt={post.caption?.slice(0, 60) || "Instagram post"} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-slate/60 px-3 text-center">
            {post.caption?.slice(0, 80) || "No preview"}
          </div>
        )}
        {isReel && (
          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-coal/70 text-white text-[10px] font-medium">
            Reel
          </span>
        )}
      </div>

      <div className="p-2.5">
        {post.caption && (
          <p className="text-xs text-ink line-clamp-2 leading-snug mb-2">{post.caption}</p>
        )}
        <div className="flex items-center gap-3 text-xs text-slate">
          <span className="inline-flex items-center gap-1">
            <HeartIcon className="w-3.5 h-3.5 text-slate/70" />
            {formatCount(post.like_count)} likes
          </span>
          <span className="inline-flex items-center gap-1">
            <ChatBubbleOvalLeftIcon className="w-3.5 h-3.5 text-slate/70" />
            {formatCount(post.comments_count)} comments
          </span>
        </div>
      </div>
    </a>
  );
}
