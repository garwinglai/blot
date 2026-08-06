"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import AiGeneratedPill from "../AiGeneratedPill";

const HOLD_MS = 2500;

// One slide: real generated ad once `src` is set, labeled placeholder until.
function Slide({ src, label }) {
  return (
    <div className="relative aspect-[4/5] w-full shrink-0 basis-full overflow-hidden">
      {src ? (
        <Image src={src} alt={label} fill className="object-cover saturate-[0.9]" sizes="(min-width: 768px) 420px, 90vw" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-apricot/15 to-grape/15 p-4">
          <span className="text-center text-xs uppercase tracking-[0.16em] text-slate/60">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}

// Step 3 visual: the ads Blot generated, in an auto-rotating carousel. Each
// slide holds for 2.5s, then the track slides right to the next. Loops.
export default function CreativeCarousel({ slides }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!slides?.length) return;
    const t = setTimeout(() => setActive((i) => (i + 1) % slides.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [active, slides]);

  if (!slides?.length) return null;

  // No outer card and no frame on the image. The ad art has its own hard edges,
  // so a hairline around it only competes with them.
  //
  // Width-capped so a 4:5 ad lands around 400px tall, the same band as the
  // other three steps' visuals. The cap is a desktop concern: there the ad
  // shares a row with the copy and ran 623px tall, taking the whole section's
  // attention. Stacked on mobile it should just fill the column.
  return (
    <div className="mx-auto w-full md:max-w-[320px]">
      {/* Same treatment as the hero's: held to the right edge of the art it
          labels, and dimmed so it reads as a disclosure. */}
      <div className="mb-2 flex justify-end">
        <AiGeneratedPill className="opacity-60" />
      </div>

      <div className="overflow-hidden rounded-2xl">
        <div
          className="flex transition-transform duration-700 ease-in-out"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {slides.map((s) => (
            <Slide key={s.label} src={s.src} label={s.label} />
          ))}
        </div>
      </div>

      {/* Position dots */}
      <div className="mt-3 flex justify-center gap-1.5">
        {slides.map((s, i) => (
          <span
            key={s.label}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              i === active ? "w-5 bg-plum" : "w-1.5 bg-slate/25"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
