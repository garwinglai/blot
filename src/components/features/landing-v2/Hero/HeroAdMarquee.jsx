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
// The strip alternates ad, plan, ad, analysis. Six generated images in a row say
// Blot makes pictures, which is both the smallest true thing about it and the
// one claim every other AI ad tool makes. Cutting a plan and a read-out in
// between says it picks the campaign and then judges the result, and a reader
// gets that from the shape of the strip without reading a word of it.
// ⚠️ `priority` IS BACK ON THE FIRST AD, because the strip is back in the
// fold. It was correct, then wrong, then correct again: while the strip lived
// under the reviews a full screen down, preloading warned in the console
// ("preloaded but not used within a few seconds") and spent fold bandwidth on
// an image many readers never reached. Above the fold the opposite is true —
// without it the first cells paint empty and the strip starts as a row of
// black rectangles.
//
// ⚠️ ONLY THE FIRST. The track is the list twice over and every cell is
// visible on a wide screen, but preloading all twelve would contend with the
// headline's font for the same early bandwidth.
function MarqueeCard({ item, isPrimary }) {
  if (item.kind === "plan") return <HeroPlanCard {...item} />;
  if (item.kind === "analysis") return <HeroAnalysisCard {...item} />;

  // ⚠️ `sizes` MIRRORS THE CELL WIDTH BELOW. An ad cell is 0.8 x the row height
  // (aspect-[4/5]), so at the 160px ceiling it is 128px and never wider. Keep it
  // in step with the height clamp: too small and Next serves an image the
  // browser has to upscale, so the ads go soft on exactly the widest screens.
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
 * ⚠️ THE STRIP IS SIZED BY HEIGHT NOW, NOT BY CARD WIDTH, and the two kinds of
 * cell take different widths at that height.
 *
 * The centred fold put this band between the subhead and the chatbox with a
 * logo row under it, so its whole height budget is what the fold has left —
 * about a third of what it had as a column of its own. Shrinking every cell
 * equally to reach that number does not work: an ad is a picture and survives
 * any size, but the plan and analysis cards are TEXT ("Budget ⋯ $50 a day",
 * five rows of it), and below roughly 15rem of width those rows stop being
 * readable. An unreadable data card is worse than no data card — it is decoration
 * pretending to be information, which is exactly what this page must not ship.
 *
 * So: one shared row height, and each kind takes the width it needs.
 *   ad    -> aspect-[4/5], the ratio Meta actually serves, so width = 0.8 × h
 *   card  -> a fixed 15rem, wide enough for a label, a dotted rule and a value
 *
 * A mixed-width marquee reads as more considered than a uniform one anyway; the
 * eye gets a rhythm instead of a metronome.
 *
 * ⚠️ THE CARDS ARE WHY THE STRIP MEANS ANYTHING. Six generated images in a row
 * say Blot makes pictures, which is the smallest true thing about it and the one
 * claim every other AI ad tool makes. Cutting a plan and a read-out in between
 * says it picks the campaign and then judges the result. Dropping them to save
 * height would have been the easy way to hit the number and it would have cost
 * the band its argument.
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
              {/* ⚠️ THE HEIGHT IS THE KNOB AND IT IS TIED TO THE VIEWPORT, not
                  to a card width. 17svh with a 104-160px clamp: the fold has
                  to hold an eyebrow, a headline, a subhead, this, a chatbox and
                  a logo row, and this is the only one of the six that can give.

                  ⚠️ THESE NUMBERS ARE MEASURED AGAINST THE LOGO ROW, which is
                  pinned inside the fold at EVERY width now. At the first pass
                  (22svh, 132-190px) the fold overflowed by 12px at 390x844 and
                  375x812, and by 63px at 360x780 — the logo row was pushed off
                  the bottom of the screen it is supposed to sit on. This band
                  gave back most of that; nav clearance and the phone gaps gave
                  the rest.
                  svh rather than vh because vh is the tall viewport with the
                  address bar hidden, and sizing the one flexible band to a
                  height the reader cannot see yet is how the fold overflows on
                  a real phone.

                  The floor is 104px: below that a 4:5 ad is under 84px wide
                  and the ad copy inside the picture stops being legible. The
                  ceiling is 160px because past it the strip starts competing
                  with the chatbox for the eye, and the chatbox is the thing to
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
