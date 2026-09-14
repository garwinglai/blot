"use client";

import Image from "next/image";
import { VisualCard, CardBody } from "./VisualChrome";

/**
 * The brand kit, led by the picture rather than by the fields.
 *
 * 4:5, not a stretch column. It's the portrait ratio a reader has seen many
 * times over (Meta's own feed ratio), so it reads as a photograph. The source
 * image must be portrait (brand-portrait is shot 9:16, see
 * scripts/gen-agency-portraits.mjs) or object-cover crops a landscape source
 * into a blurry sliver.
 *
 * The photo is a full-height column, not a thumbnail above the text. A brand
 * kit's image is the loudest thing a designer hands you.
 *
 * ⚠️ Swatch hex values are literal, not theme tokens. This is a fictional
 * brand's palette, read off the photograph, and has to look like someone
 * else's, not ours.
 *
 * ⚠️ ring-ink/25 on the swatches, not /[0.08]. The palette's charcoal
 * (#3C3B40) needs a visible ring against the dark card (#1f1d26); a faint ring
 * makes the swatch look like a hole in the row.
 *
 * The voice lines are the only prose on this card, because a voice can only
 * be shown in words.
 *
 * The field labels ("Voice examples", "Who they are") match the product's own
 * labels, so a reader recognizes the real screen.
 */
const PALETTE = ["#6F8F72", "#3C3B40", "#C9BCA6", "#A8562F"];

const VOICE = [
  "Built for long days, not lookbooks.",
  "It will not quit at mile ten. Neither will you.",
];

const AUDIENCE = ["Weekend hikers, 30 to 50", "Already own good boots"];

function Field({ title, children }) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate">{title}</p>
      {children}
    </div>
  );
}

export default function VoiceVisual() {
  return (
    <VisualCard caption="Your brand kit">
      {/* items-start, not the default centering, so the photo column keeps its
          own aspect-ratio height instead of being sized to the row's content. */}
      <CardBody className="flex-row items-start gap-4 sm:gap-5">
        <div className="relative aspect-[4/5] w-[112px] shrink-0 overflow-hidden rounded-lg bg-ink/[0.04] ring-1 ring-ink/[0.08] min-[400px]:w-[140px] sm:w-[180px] lg:w-[204px]">
          <Image
            src="/landing/agency/brand-portrait.webp"
            alt=""
            fill
            sizes="204px"
            className="object-cover"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-start gap-3.5">
          <div>
            <p className="truncate text-[15px] font-semibold leading-tight text-ink">
              Ridgeline Supply
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-slate">Outdoor apparel</p>
            <div className="mt-2.5 flex gap-1.5">
              {PALETTE.map((hex) => (
                <span
                  key={hex}
                  style={{ backgroundColor: hex }}
                  className="h-5 w-5 rounded-full ring-1 ring-ink/25"
                />
              ))}
            </div>
          </div>

          <Field title="Voice examples">
            <div className="space-y-1.5">
              {VOICE.map((q) => (
                <p
                  key={q}
                  className="border-l-2 border-plum/40 pl-2.5 text-[12px] italic leading-snug text-ink/85"
                >
                  {q}
                </p>
              ))}
            </div>
          </Field>

          <Field title="Who they are">
            <div className="flex flex-wrap gap-1.5">
              {AUDIENCE.map((t) => (
                <span
                  key={t}
                  className="rounded bg-ink/[0.05] px-2 py-1 text-[11px] leading-snug text-ink/80"
                >
                  {t}
                </span>
              ))}
            </div>
          </Field>
        </div>
      </CardBody>
    </VisualCard>
  );
}
