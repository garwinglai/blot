"use client";

import Image from "next/image";
import { VisualCard, CardBody } from "./VisualChrome";

/**
 * The brand kit, led by the picture rather than by the fields.
 *
 * ⚠️ 4:5, NOT A STRETCH COLUMN. The photo used to take whatever height the card
 * had, which under a fixed-height box meant a 168x330 sliver — nearly 1:2, a
 * shape no camera produces and no brand board would ever crop to. 4:5 is the
 * portrait ratio a reader has actually seen ten thousand times (it is Meta's own
 * feed ratio), so the picture reads as a photograph rather than as a column that
 * happens to contain one. It also means the card is now as tall as its content
 * instead of the other way round.
 *
 * ⚠️ THE SOURCE IS PORTRAIT, AND IT HAS TO BE. This column ran pack-lifestyle,
 * a 400x300 landscape frame, inside a 168x330 portrait box — so object-cover
 * scaled 300px of source height UP to 330 and cropped the width away, and the
 * reader got an enlarged middle third of an already small picture. It read as
 * blurry because it was. brand-portrait is shot 9:16 at 480x854, which covers
 * this column at 2x with room (scripts/gen-agency-portraits.mjs).
 *
 * ⚠️ THE PHOTOGRAPH IS A FULL-HEIGHT COLUMN, NOT A THUMBNAIL ABOVE THE TEXT.
 * It was a 132x88 tile sitting on top of three stacked field blocks, which made
 * the card read as a form that happened to have a picture on it. A brand kit is
 * the opposite of a form: the image is the loudest thing a designer hands you.
 * Giving it its own column and the card's whole height inverts that order
 * without adding a single word.
 *
 * ⚠️ THE SWATCH HEX IS LITERAL, NOT THEME TOKENS. This is a fictional brand's
 * palette and it has to look like someone else's. Drawing it in plum and sage
 * would be showing the reader OUR swatches and calling them theirs. The four are
 * read off the photograph so the picture and the dots agree.
 *
 * ⚠️ ring-ink/25 ON THE SWATCHES, NOT /[0.08]. The charcoal in this palette is
 * #3C3B40 and the dark card is #1f1d26 — at an 8% ring the swatch stopped being
 * a swatch and became a hole in the row. The ring is the only thing separating
 * them.
 *
 * ⚠️ THE VOICE LINES ARE THE ONLY PROSE LEFT AND THEY STAY. Everything else on
 * this card became a picture; a voice cannot. "Direct, warm, no hype" describes
 * a voice, two written sentences ARE one, and twelve words is the cheapest
 * possible way to prove it.
 *
 * ⚠️ THE FIELD NAMES ARE THE PRODUCT'S, VERBATIM. "Voice examples" is
 * BrandFeedstockSection's FieldHeader title and "Who they are" is AvatarTab's. A
 * reader who signs up should recognise this screen rather than discover it was a
 * nicer drawing than the thing.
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
      {/* ⚠️ items-stretch, NOT the default centring. The photo column takes the
          card's height by filling this row, and a row that centres its children
          sizes them to their content instead — which is how the picture ended up
          a tile in the first place. */}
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
