"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { NOMOHAUS_BRAND } from "@/content/landing-v2";

const ROTATE_MS = 3200;

const business = NOMOHAUS_BRAND.tabs.find((t) => t.key === "business");
const brand = NOMOHAUS_BRAND.tabs.find((t) => t.key === "brand");
const creative = NOMOHAUS_BRAND.tabs.find((t) => t.key === "creative");

// Three brand-kit views Blot returns. Colors/brand first, then context, voice.
const VIEWS = [
  { key: "brand", label: "Brand" },
  { key: "business", label: "Business" },
  { key: "voice", label: "Voice" },
];

function Field({ label, children }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-[0.16em] text-slate/60">{label}</p>
      <div className="mt-1 text-sm text-ink">{children}</div>
    </div>
  );
}

function Pills({ items, tone = "neutral" }) {
  const cls =
    tone === "avoid"
      ? "border-apricot/40 text-ink/70 line-through decoration-apricot/60"
      : "border-slate/20 text-ink";
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <span key={it} className={`rounded-full border px-2.5 py-0.5 text-xs ${cls}`}>
          {it}
        </span>
      ))}
    </div>
  );
}

function ViewBody({ viewKey }) {
  if (viewKey === "brand") {
    return (
      <div className="space-y-3">
        <Field label="Colors">
          <div className="flex gap-2">
            {brand.colors.map((c) => (
              <span
                key={c.hex}
                className="h-7 w-7 rounded-md border border-slate/15"
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </Field>
        <Field label="Tagline">
          <span className="italic">“{brand.tagline}”</span>
        </Field>
        <Field label="Typography">
          <Pills items={brand.typography} />
        </Field>
      </div>
    );
  }
  if (viewKey === "business") {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-ink">{business.name}</span>
          <span className="rounded-full bg-slate/10 px-2 py-0.5 text-xs text-slate">
            {business.industry}
          </span>
        </div>
        <Field label="What they sell">
          <span className="line-clamp-2 text-[13px] leading-snug">{business.description}</span>
        </Field>
        <Field label="Audience">
          <span className="line-clamp-2 text-[13px] leading-snug">{business.audience}</span>
        </Field>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Field label="Voice">
        <Pills items={creative.voice} />
      </Field>
      <Field label="Value props">
        <Pills items={creative.valueProps.slice(0, 2)} />
      </Field>
      <Field label="Words to avoid">
        <Pills items={creative.wordsToAvoid} tone="avoid" />
      </Field>
    </div>
  );
}

// Step 1: a static chat (user dropped their URL, Blot replied with a brand
// kit). The only motion is the brand kit rotating through three views. Fixed
// height so it never shifts the layout.
export default function BrandChatCard() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setActive((i) => (i + 1) % VIEWS.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [paused]);

  return (
    <div
      className="w-full rounded-2xl border border-slate/15 bg-paper p-5 shadow-sm shadow-ink/5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* User dropped their URL (static); the URL is clickable to the live site */}
      <div className="flex justify-end">
        <div className="rounded-2xl rounded-br-sm bg-coal px-4 py-2.5 text-sm text-cream">
          Here&apos;s my store:{" "}
          <a
            href={NOMOHAUS_BRAND.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-cream/40 underline-offset-2 transition-colors hover:decoration-cream"
          >
            {NOMOHAUS_BRAND.url}
          </a>
        </div>
      </div>

      {/* Blot replied with the brand kit (static) */}
      <div className="mt-3 flex items-center gap-1.5">
        <Image src="/logo/primary.png" alt="Blot" width={16} height={16} className="h-4 w-4 object-contain" />
        <span className="text-xs font-semibold text-ink">Blot</span>
      </div>
      <p className="mt-1.5 text-sm text-ink/80">Done. Here&apos;s your brand kit.</p>

      {/* Brand kit — the only thing that rotates */}
      <div className="mt-2.5 rounded-xl border border-slate/15 bg-slate/[0.02] p-4">
        <div className="flex items-center gap-4">
          {VIEWS.map((v, i) => (
            <button
              key={v.key}
              onClick={() => {
                setActive(i);
                setPaused(true);
              }}
              className={`text-xs transition-colors ${
                active === i ? "font-semibold text-ink" : "font-medium text-slate hover:text-ink"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="mt-3 h-px w-full bg-slate/10" />

        {/* Fixed-height body so rotation never changes the card height */}
        <div className="mt-3 h-[168px] overflow-hidden">
          <div key={active} className="brand-view">
            <ViewBody viewKey={VIEWS[active].key} />
          </div>
        </div>
      </div>

      <style jsx>{`
        .brand-view {
          animation: brandFade 0.4s ease;
        }
        @keyframes brandFade {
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
