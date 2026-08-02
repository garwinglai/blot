"use client";

/**
 * Brief pre-rows spinner — shown for the few seconds after the build starts but
 * before any cohort rows exist. Once rows appear, CreativeStagedView's
 * GeneratingPane takes over and shows per-ad media type + expected time.
 */
export default function CreativeGeneratingState({ progress }) {
  const total = progress?.total || 0;
  const headline = total > 0 ? `Building your ${total} ${total === 1 ? "ad" : "ads"}.` : "Building your ads.";

  return (
    <div className="h-full flex flex-col items-center justify-center px-6 py-12">
      <div className="max-w-md w-full text-center">
        <h2 className="text-[18px] font-semibold text-ink mb-2 leading-tight">
          {headline}
        </h2>
        <p className="text-[13px] text-slate/70 leading-relaxed mb-6">
          Setting up each ad. They&rsquo;ll build in one by one.
        </p>

        <div className="h-1.5 w-full rounded-full bg-slate/10 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-plum animate-pulse" />
        </div>
      </div>
    </div>
  );
}
