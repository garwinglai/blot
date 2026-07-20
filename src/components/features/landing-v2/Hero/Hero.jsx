"use client";

import {
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
} from "@heroicons/react/24/solid";
import { HERO_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import HeroChatInput from "./HeroChatInput";
import HighlightText from "../HighlightText";

const fmt = (n) => n.toLocaleString("en-US");

// Outcome pills: the metrics Blot moves, each with its good-result direction.
function MetricPill({ label, direction }) {
  const Arrow = direction === "down" ? ArrowTrendingDownIcon : ArrowTrendingUpIcon;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/60 px-3 py-1 shadow-sm backdrop-blur-md">
      <span className="text-[13px] font-medium text-ink/70">{label}</span>
      <Arrow className="w-3.5 h-3.5 text-emerald-600" />
    </span>
  );
}

// Meta wordmark glyph, in Meta's brand blue, for the eyebrow.
function MetaGlyph({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z" />
    </svg>
  );
}

export default function HeroV2({ onOpenSignup }) {
  const { metaEyebrow, headlineParts, subhead, valueLine, metrics } = HERO_V2;

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col items-center text-center">
      <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/50 px-4 py-1.5 shadow-sm backdrop-blur-md">
        <span className="text-[11px] md:text-xs font-semibold uppercase tracking-[0.2em] text-ink/80">
          {metaEyebrow.pre}
        </span>
        <MetaGlyph className="w-3.5 h-3.5 text-[#0081FB]" />
        <span className="text-[11px] md:text-xs font-semibold uppercase tracking-[0.2em] text-ink/80">
          {metaEyebrow.post}
        </span>
      </div>

      <h1 className="text-[1.875rem] md:text-[3rem] font-semibold text-ink leading-[1.05] tracking-[-0.03em] mb-5">
        {headlineParts.map((part, i) => (
          <span key={i} className="block md:whitespace-nowrap">
            {part.text}
          </span>
        ))}
      </h1>

      <p className="max-w-lg text-[15px] md:text-[17px] text-slate leading-relaxed mb-8">
        {subhead.pre}
        {valueLine.strike && (
          <span className="text-slate/70 line-through decoration-slate/40 decoration-1 [text-decoration-skip-ink:none]">
            {valueLine.strike}
          </span>
        )}
        {valueLine.mid}
        <span className="text-ink font-semibold">{valueLine.emphasis}</span>
      </p>

      <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
        {metrics.map((m) => (
          <MetricPill key={m.label} label={m.label} direction={m.direction} />
        ))}
      </div>

      <HeroChatInput onOpenSignup={onOpenSignup} />

      <p className="mt-5 text-sm md:text-base font-semibold text-ink">
        <HighlightText
          text={HERO_V2.creditsNote.replace("{signup}", fmt(SIGNUP_GRANT))}
          accent={`${fmt(SIGNUP_GRANT)} credits`}
        />
      </p>
    </div>
  );
}
