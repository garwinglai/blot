import Image from "next/image";
import HeroPlanCard from "./HeroPlanCard";
import HeroAnalysisCard from "./HeroAnalysisCard";

// Both edges feather out so ads slide in and out of view instead of getting
// clipped. The visible band is the middle ~64% of the track.
const EDGE_FADE =
  "linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%)";

// The track holds the list twice so the -50% translate lands on the duplicate
// and the loop reads as one continuous pan. Spacing is padding on each cell,
// not flex gap: gap would leave a half-gap remainder at the seam and the loop
// would visibly stutter once per cycle.
// The strip alternates ad, plan, ad, analysis, so a reader gets from its shape
// that Blot picks a campaign and judges the result, not just makes pictures.
//
// ⚠️ `priority` on the first ad, since the strip renders above the fold and
// paints as a row of black rectangles without it.
//
// ⚠️ Only the first. The track is the list twice over and every cell is
// visible on a wide screen, but preloading all twelve would contend with the
// headline's font for the same early bandwidth.
function MarqueeCard({ item, isPrimary }) {
  if (item.kind === "plan") return <HeroPlanCard {...item} />;
  if (item.kind === "analysis") return <HeroAnalysisCard {...item} />;

  // ⚠️ `sizes` mirrors the cell width below. An ad cell is 0.8x the row height
  // (aspect-[4/5]), so at the 160px ceiling it is 128px and never wider. Keep
  // it in step with the height clamp, or Next serves an image the browser has
  // to upscale and the ads go soft on the widest screens.
  return (
    <Image
      src={item.src}
      alt={isPrimary ? item.alt : ""}
      fill
      sizes="128px"
      className="object-cover"
      priority={isPrimary && item.first}
    />
  );
}

/**
 * ⚠️ The strip is sized by height, not by card width, and the two kinds of
 * cell take different widths at that height. An ad is a picture and survives
 * any size, but the plan and analysis cards are text ("Budget ⋯ $50 a day",
 * five rows of it), and below roughly 15rem of width those rows stop being
 * readable. An unreadable data card is decoration pretending to be
 * information.
 *
 * So: one shared row height, and each kind takes the width it needs.
 *   ad    -> aspect-[4/5], the ratio Meta actually serves, so width = 0.8 × h
 *   card  -> a fixed 15rem (w-60), wide enough for a label, a dotted rule and
 *            a value
 *
 * The cards are why the strip means anything: six generated images in a row
 * would say only that Blot makes pictures, the one claim every AI ad tool
 * makes. Cutting a plan and a read-out in says it also picks the campaign and
 * judges the result.
 */
export default function HeroAdMarquee({ ads }) {
  if (!ads?.length) return null;

  const track = [...ads, ...ads];

  return (
    <div
      className="group w-full overflow-hidden py-1"
      style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
    >
      {/* Pauses on hover so a specific ad can be looked at. */}
      <div className="animate-hero-marquee flex w-max items-stretch group-hover:[animation-play-state:paused]">
        {track.map((item, i) => {
          const isCard = item.kind === "plan" || item.kind === "analysis";
          return (
            <div key={`${item.id ?? item.src}-${i}`} className="shrink-0 pr-3">
              {/* ⚠️ The height is the knob and it is tied to the viewport, not
                  to a card width: this is the one flexible band in the fold
                  (headline, subhead, this, chatbox), so it's the one that
                  gives when the fold is tight.

                  svh rather than vh, since vh is the tall viewport with the
                  address bar hidden, and sizing to a height the reader cannot
                  see yet is how the fold overflows on a real phone.

                  The floor is 104px: below that a 4:5 ad is under 84px wide
                  and the ad copy inside the picture stops being legible. The
                  ceiling is 160px, past which the strip starts competing with
                  the chatbox for the eye, and the chatbox is the thing to
                  click. */}
              <div
                className={`relative h-[clamp(6rem,17svh,10rem)] max-[380px]:h-[15svh] md:h-[clamp(9.5rem,17svh,10rem)] overflow-hidden rounded-xl border border-ink/10 bg-card shadow-sm shadow-ink/5 ${
                  isCard ? "w-60" : "aspect-[4/5]"
                }`}
              >
                <MarqueeCard
                  item={{ ...item, first: i === 0 }}
                  isPrimary={i < ads.length}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
