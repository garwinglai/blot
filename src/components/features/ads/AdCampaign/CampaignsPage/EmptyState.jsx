"use client";

import Link from "next/link";
import Image from "next/image";

export default function EmptyState({ type }) {
  if (type === "not-connected") {
    return (
      <div className="text-center py-16">
        <Image
          src="/blottie/construction.png"
          alt="Connect Meta"
          width={120}
          height={120}
          className="mx-auto mb-6 opacity-80"
        />
        <h2 className="text-lg font-medium text-ink mb-2">Connect Meta to view campaigns</h2>
        <p className="text-slate mb-6 max-w-md mx-auto">
          Link your Meta Ads account to see your campaigns, track performance, and get AI-powered optimization advice.
        </p>
        <Link
          href="/settings?tab=integrations"
          className="inline-flex px-6 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 transition-colors"
        >
          Connect Meta
        </Link>
      </div>
    );
  }

  return (
    <div className="text-center py-16">
      <Image
        src="/blottie/lost.svg"
        alt="No campaigns"
        width={120}
        height={120}
        className="mx-auto mb-6 opacity-80"
      />
      <h2 className="text-lg font-medium text-ink mb-2">No campaigns yet</h2>
      <p className="text-slate mb-6 max-w-md mx-auto">
        Create your first campaign in Meta Ads Manager, then come back here to track its performance.
      </p>
      <a
        href="https://adsmanager.facebook.com"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex px-6 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 transition-colors"
      >
        Open Meta Ads Manager
      </a>
    </div>
  );
}
