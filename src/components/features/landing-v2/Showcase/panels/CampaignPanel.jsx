import Image from "next/image";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { PanelHeader, ApprovalFooter } from "./PanelChrome";

// The plan Blot hands over before anything is spent. Same four facts the real
// PlanBlock leads with, in the same order: what it's for, what it costs, who
// sees it, what's being tested.
const ROWS = [
  ["Objective", "Sales"],
  ["Budget", "$60 / day · 14 days"],
  ["Audience", "Advantage+ and a 1% lookalike"],
  ["Testing", "3 angles · 6 ads"],
];

// The three ad sets, each with the angle it argues. This row is what makes the
// plan legible as a TEST rather than as one ad with a budget — three arguments
// running against each other is the strategy, and a reader who only sees
// "$60/day" has not been shown one.
//
// ⚠️ THREE DIFFERENT ADS, NOT THE SAME ONE THREE TIMES. Each thumbnail is real
// art Blot generated for this product on that angle, which is the only way the
// row proves what it claims. It said greens for a while and pulled two of the
// three thumbnails from coffee ads, so the panel was arguing "three angles" with
// pictures of a different product.
const SETS = [
  { name: "Roasted the day it ships", ads: 2, src: "/landing/create/ad-coffee-fresh.webp" },
  { name: "Cheaper than your cafe", ads: 2, src: "/landing/create/ad-coffee-value.webp" },
  { name: "Never buy stale beans again", ads: 2, src: "/landing/create/ad-coffee.webp" },
];

export default function CampaignPanel() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Campaign plan" meta="Draft" />

      <div className="shrink-0 border-b border-slate/10 px-3 md:px-4">
        {ROWS.map(([label, value]) => (
          <div key={label} className="flex items-center gap-2.5 border-b border-slate/10 py-2 last:border-b-0 md:gap-3 md:py-2.5">
            <CheckCircleIcon className="h-4 w-4 shrink-0 text-plum" />
            <span className="w-[62px] shrink-0 text-[9px] uppercase tracking-wide text-slate md:w-[68px] md:text-[10px]">
              {label}
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink md:text-[12px]">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex-1 overflow-hidden px-3 py-2 md:px-4 md:py-3">
        <p className="mb-2 text-[10px] uppercase tracking-wide text-slate/70">Ad sets</p>
        <div className="space-y-1.5">
          {SETS.map((set) => (
            <div key={set.name} className="flex items-center gap-2 rounded-lg bg-ink/[0.02] px-2 py-1 md:gap-2.5 md:px-2.5 md:py-1.5">
              <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-md md:h-7 md:w-7">
                <Image src={set.src} alt="" fill sizes="28px" className="object-cover saturate-[0.9]" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-ink md:text-[12px]">{set.name}</span>
              <span className="shrink-0 text-[10px] tabular-nums text-slate md:text-[11px]">{set.ads} ads</span>
            </div>
          ))}
        </div>
      </div>

      {/* "Push to Meta" is the same words every commit button on this page uses.
          One name for the act of committing work, everywhere it happens. */}
      <ApprovalFooter approveLabel="Push to Meta" />
    </div>
  );
}
