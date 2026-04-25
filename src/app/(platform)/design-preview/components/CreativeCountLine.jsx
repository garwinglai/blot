"use client";

export default function CreativeCountLine({ vm }) {
  if (!vm) return null;
  const totalAds = vm.adSets.reduce((sum, a) => sum + (a.ads_per_ad_set || 0), 0);
  const angles = Math.max(3, Math.min(8, Math.round(totalAds / 4)));

  return (
    <div className="flex items-center gap-2 text-[13px] text-ink/70">
      <span className="text-plum">→</span>
      <p>
        Next, Blot will draft{" "}
        <strong className="text-ink">{totalAds} ads across {angles} angles</strong>{" "}
        for you to review.
      </p>
    </div>
  );
}
