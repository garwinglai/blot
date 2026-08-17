"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircleIcon, CheckIcon } from "@heroicons/react/24/solid";
import { ArrowPathIcon } from "@heroicons/react/24/outline";

const HOLD_MS = 4200;

// The plan brief Blot hands you before launch: the campaign at a glance, with
// approve/deny. Mirrors PlanBlock + the approval footer in the real app.
const PLAN_ROWS = [
  ["Budget", "$100/day"],
  ["Objective", "Sales"],
  ["Audience", "Advantage+ and Lookalike"],
  ["Testing", "3 angles · 6 ads"],
];

function BriefView() {
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-3.5 pb-2">
        <p className="text-[13px] font-semibold text-ink">Your campaign plan</p>
      </div>
      <div className="flex-1 px-4">
        {PLAN_ROWS.map(([label, value]) => (
          <div
            key={label}
            className="flex items-center gap-3 py-[13px] border-b border-slate/10 last:border-b-0"
          >
            <CheckCircleIcon className="w-4 h-4 text-plum shrink-0" />
            <span className="w-24 shrink-0 text-[11px] text-slate uppercase tracking-wide">
              {label}
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-ink">{value}</span>
          </div>
        ))}
      </div>
      <ApprovalFooter approveLabel="Push to Meta" />
    </div>
  );
}

// ── Creatives view: a compact replica of the real CreativesTab —
// left nav (angles → ads with status checks) | right preview pane with
// placement tabs, a Regenerate ad pill, and the Meta feed ad preview.

const NAV_ADS = [
  { label: "Ad 1", focused: true, image: "/landing/research/competitors/comp-lifestyle.jpg" },
  { label: "Ad 2", focused: false, image: "/landing/research/competitors/comp-portrait.jpg" },
  { label: "Ad 3", focused: false, image: "/landing/research/competitors/comp-crate-doodle.jpg" },
];

const PLACEMENT_TABS = ["Feed", "Stories", "Reels"];

function NavCheck() {
  return (
    <span className="shrink-0 w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center">
      <CheckIcon className="w-2 h-2 text-white" strokeWidth={3} />
    </span>
  );
}

// The brand-gradient ring + dark pill from CreativePreviewArea's regenerate button.
function RegeneratePill() {
  return (
    <motion.div
      animate={{ backgroundPositionX: ["100%", "0%"], backgroundPositionY: ["0%", "100%"] }}
      transition={{ duration: 3.5, repeat: Infinity, ease: "linear" }}
      style={{
        background:
          "linear-gradient(225deg, var(--color-plum) 0%, var(--color-apricot) 25%, var(--color-grape) 50%, var(--color-apricot) 75%, var(--color-plum) 100%)",
        backgroundSize: "300% 300%",
        padding: "2px",
      }}
      className="inline-block rounded-full"
    >
      <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-coal text-cream text-[10px] font-medium">
        <ArrowPathIcon className="w-3 h-3" />
        Regenerate
      </span>
    </motion.div>
  );
}

// Shared approve/deny footer. `approveLabel` is a prop because the label used to
// change per tab ("Approve brief" / "Approve ads"); both now read "Push to Meta"
// to match the Before/After card, so the page has ONE name for the button that
// commits work. The prop stays rather than being inlined, since which tab is
// being approved is a real distinction that may want its own words again.
//
// Approve is PLUM, the brand accent, and every approval primary on this page is
// the same plum for the same reason: approving is the one moment the product
// hands control back to the person, and it should look identical everywhere it
// happens. It was coal, which is also the colour of chat bubbles and the
// Regenerate pill, so the single most important control on the page was wearing
// the page's default dark.
function ApprovalFooter({ approveLabel }) {
  return (
    <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate/10">
      <span className="px-3 py-1.5 rounded-lg text-[12px] text-slate">Deny</span>
      <span className="px-3 py-1.5 rounded-lg bg-plum text-cream text-[12px] font-medium">
        {approveLabel}
      </span>
    </div>
  );
}

// Meta feed ad preview — compact replica of FeedAdPreview, real image.
function FeedPreview({ image }) {
  return (
    <div className="w-full max-w-[164px] bg-white border border-slate/15 rounded-lg shadow-sm overflow-hidden text-ink">
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <div className="w-5 h-5 rounded-full bg-plum/15 flex items-center justify-center text-plum text-[9px] font-semibold shrink-0">
          B
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold leading-tight truncate">Your Brand</p>
          <p className="text-[8px] text-slate leading-tight">Sponsored</p>
        </div>
        <span className="text-slate text-[12px] leading-none">···</span>
      </div>

      <p className="text-[9px] px-2 pb-1.5 leading-snug">
        Cozy season is here. 40% off our bestseller this week.
      </p>

      <div className="relative aspect-square bg-slate/5">
        <Image src={image} alt="" fill className="object-cover saturate-[0.9]" sizes="164px" />
      </div>

      <div className="flex items-center gap-1.5 px-2 py-1.5 bg-slate/5 border-t border-slate/10">
        <div className="min-w-0 flex-1">
          <p className="text-[8px] text-slate uppercase tracking-wide truncate">yourbrand.com</p>
          <p className="text-[9px] font-semibold leading-tight truncate">Shop the bestseller</p>
        </div>
        <span className="bg-slate/15 text-ink text-[9px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap">
          Shop now
        </span>
      </div>
    </div>
  );
}

function CreativesView() {
  const focused = NAV_ADS.find((a) => a.focused) || NAV_ADS[0];
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left nav: angle group → ads with status checks */}
        <div className="w-[88px] shrink-0 border-r border-slate/10 bg-paper/40 py-3 px-2">
          <p className="px-1.5 mb-1.5 text-[10px] font-medium text-slate/70">Pain point</p>
          <ul className="space-y-0.5">
            {NAV_ADS.map((ad) => (
              <li key={ad.label}>
                <span
                  className={`flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-md text-[11px] ${
                    ad.focused ? "bg-plum/10 text-plum" : "text-ink"
                  }`}
                >
                  <NavCheck />
                  <span className="truncate">{ad.label}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right pane: placement tabs + regenerate + feed preview */}
        <div className="flex-1 min-w-0 px-3 py-3">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1">
              {PLACEMENT_TABS.map((t, i) => (
                <span
                  key={t}
                  className={`text-[10px] px-2 py-0.5 rounded-md border ${
                    i === 0
                      ? "bg-plum text-white border-plum"
                      : "bg-white text-ink border-slate/25"
                  }`}
                >
                  {t}
                </span>
              ))}
            </div>
            <RegeneratePill />
          </div>
          <div className="flex justify-center">
            <FeedPreview image={focused.image} />
          </div>
        </div>
      </div>

      <ApprovalFooter approveLabel="Push to Meta" />
    </div>
  );
}

const TABS = [
  { key: "brief", label: "Brief", View: BriefView },
  { key: "creatives", label: "Creatives", View: CreativesView },
];

// Step 4 visual: a tabbed card that auto-rotates between the campaign brief
// (approve/deny) and the creatives editor Blot fills before launch. Mirrors
// the real PlanBlock approval + CreativesTab. Tabs are also clickable.
export default function PlanBriefShowcase() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setActive((i) => (i + 1) % TABS.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [active]);

  const ActiveView = TABS[active].View;

  // A surface, not a frame. This step and step 4 are the only visuals that are
  // actual app panels — tabs across the top, an action bar at the bottom — and
  // a Deny/Approve row floating on the page background reads as page content. A
  // white fill contains it without putting a hairline back around everything.
  // Steps 2 and 3 stay bare: a chat reply has no frame in the real product, and
  // ad art has its own edges.
  return (
    <div className="w-full max-w-md mx-auto bg-card rounded-2xl shadow-sm shadow-ink/5 overflow-hidden">
      {/* Tabs */}
      <div className="flex items-center gap-5 px-4 pt-3 border-b border-slate/10">
        {TABS.map((t, i) => (
          <button
            key={t.key}
            onClick={() => setActive(i)}
            className={`-mb-px border-b-2 pb-2.5 text-xs transition-colors ${
              active === i
                ? "border-plum font-semibold text-ink"
                : "border-transparent font-medium text-slate hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Animated body — fixed height so the crossfade doesn't jump layout */}
      <div className="relative h-[344px] overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={TABS[active].key}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.32, ease: "easeOut" }}
            className="absolute inset-0"
          >
            <ActiveView />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
