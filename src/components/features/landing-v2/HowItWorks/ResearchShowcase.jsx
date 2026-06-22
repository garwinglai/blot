"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { Square2StackIcon, ChatBubbleOvalLeftIcon } from "@heroicons/react/24/outline";
import { HeartIcon, CheckBadgeIcon } from "@heroicons/react/24/solid";
import { RESEARCH_SHOWCASE } from "@/content/landing-v2";

const ROTATE_MS = 3600;

// Card metadata mirrors the app: competitor ads show how long they've run (the
// public signal Meta exposes) + live variations; Instagram posts show engagement.
function CardMeta({ tab, img }) {
  if (tab.key === "competitors") {
    return (
      <div className="flex items-center justify-between px-2 py-1.5 text-[10px] text-slate">
        <span className="flex min-w-0 items-center gap-1">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
          <span className="truncate">{img.running}</span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5">
          <Square2StackIcon className="h-3 w-3" />
          {img.variations}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 px-2 py-1.5 text-[10px] text-slate">
      <span className="flex items-center gap-1">
        <HeartIcon className="h-3 w-3 text-rose-400" />
        {img.likes}
      </span>
      <span className="flex items-center gap-1">
        <ChatBubbleOvalLeftIcon className="h-3 w-3" />
        {img.comments}
      </span>
    </div>
  );
}

function ResultGrid({ tab }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {tab.images.map((img) => (
        <div
          key={img.src}
          className={`overflow-hidden rounded-lg border bg-paper ${
            img.pick ? "border-plum/50 ring-1 ring-plum/30" : "border-slate/15"
          }`}
        >
          <div className="relative aspect-square w-full bg-slate/5">
            <Image src={img.src} alt={img.alt} fill className="object-cover saturate-[0.9]" sizes="220px" />
            {img.pick && (
              <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-plum px-1.5 py-0.5 text-[9px] font-semibold text-cream shadow-sm">
                <CheckBadgeIcon className="h-2.5 w-2.5" />
                Use this
              </span>
            )}
          </div>
          <CardMeta tab={tab} img={img} />
        </div>
      ))}
    </div>
  );
}

// The chat under the copy: the user asks, Blot answers, in sync with the active
// tab. Lives beside the text now (not inside the results card).
function ResearchChat({ tab }) {
  return (
    <div className="mt-6 rounded-xl border border-slate/15 bg-paper p-3.5 shadow-sm shadow-ink/5">
      {/* The user's question */}
      <div className="flex justify-end">
        <div className="rounded-2xl rounded-br-sm bg-coal px-4 py-2.5 text-sm text-cream">
          {tab.prompt}
        </div>
      </div>

      {/* Blot answers */}
      <div className="mt-3 flex items-center gap-1.5">
        <Image
          src="/logo/primary.png"
          alt="Blot"
          width={16}
          height={16}
          className="h-4 w-4 object-contain"
        />
        <span className="text-xs font-semibold text-ink">Blot</span>
      </div>
      <p className="mt-1.5 text-sm text-ink/80">{tab.reply}</p>
    </div>
  );
}

// The results card: tabs switch between competitor ads and Instagram posts
// (click to switch — no auto-motion), then the grid and Blot's take.
function ResultsCard({ tabs, active, setActive, tab }) {
  return (
    <div className="rounded-2xl border border-slate/15 bg-paper p-5 shadow-sm shadow-ink/5">
      {/* Tabs */}
      <div className="flex items-center gap-5">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            onClick={() => setActive(i)}
            className={`-mb-px border-b-2 pb-2 text-xs transition-colors ${
              active === i
                ? "border-ink font-semibold text-ink"
                : "border-transparent font-medium text-slate hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="h-px w-full bg-slate/10" />

      <div className="mt-4">
        <div key={tab.key} className="research-grid">
          <ResultGrid tab={tab} />
        </div>
      </div>

      <style jsx>{`
        .research-grid {
          animation: researchFade 0.4s ease;
        }
        @keyframes researchFade {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
}

// Step 2: results card on the left, copy + chat on the right. The card auto-
// cycles between competitor ads and Instagram posts; hover or a manual tab click
// pauses it. The chat under the text stays in sync with the active tab.
export default function ResearchShowcase({ step }) {
  const { tabs } = RESEARCH_SHOWCASE;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const tab = tabs[active];

  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setActive((i) => (i + 1) % tabs.length), ROTATE_MS);
    return () => clearTimeout(t);
  }, [active, paused, tabs.length]);

  // A manual tab click stops the auto-cycle so it doesn't fight the user.
  const pickTab = (i) => {
    setActive(i);
    setPaused(true);
  };

  return (
    <div
      className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-14"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="md:order-1">
        <ResultsCard tabs={tabs} active={active} setActive={pickTab} tab={tab} />
      </div>
      <div className="md:order-2">
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-slate">
          {step.eyebrow}
        </p>
        <h3 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">{step.title}</h3>
        <p className="mt-3 text-base leading-relaxed text-ink/75">{step.caption}</p>
        <ResearchChat tab={tab} />
      </div>
    </div>
  );
}
