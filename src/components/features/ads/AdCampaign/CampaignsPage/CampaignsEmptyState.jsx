"use client";

import Image from "next/image";

const VARIANTS = {
  metaNotConnected: {
    title: "Connect Meta to see your campaigns",
    body: "Once you connect Meta, your live campaigns and history show up here.",
  },
  metaEmpty: {
    title: "Nothing live on Meta yet",
    body: "Campaigns show up here once you launch a draft, or if you already run them in Ads Manager.",
  },
  draftsEmpty: {
    title: "No drafts yet",
    body: "Start a campaign and Blot can plan the whole thing with you, or you can fill it in yourself with Blot on hand. Either way it stays here until you launch it.",
  },
};

export default function CampaignsEmptyState({ variant, action }) {
  const copy = VARIANTS[variant] || VARIANTS.metaEmpty;

  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="w-32 h-32 mb-6 opacity-90">
        <Image
          src="/blottie/lost.svg"
          alt=""
          width={128}
          height={128}
          className="w-full h-full"
          priority={false}
        />
      </div>
      <h3 className="text-base font-medium text-ink mb-1.5">{copy.title}</h3>
      <p className="text-sm text-slate max-w-sm leading-relaxed mb-6">{copy.body}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="px-4 py-2 text-sm font-medium text-on-plum bg-plum rounded-lg hover:bg-plum/90 transition-colors"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
