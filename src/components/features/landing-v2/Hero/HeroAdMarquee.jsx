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
function MarqueeCard({ item, isPrimary }) {
  if (item.kind === "plan") return <HeroPlanCard {...item} />;
  if (item.kind === "analysis") return <HeroAnalysisCard {...item} />;

  // ⚠️ `sizes` MIRRORS THE CARD'S clamp() BELOW, and has to keep mirroring it.
  // It said 240px while the card grew to 272px, which does not break the layout
  // — it just makes Next serve an image too small for the box and lets the
  // browser upscale it, so the ads go soft on exactly the screens the card got
  // bigger for. 425px is where 64vw stops being the winning term of the clamp
  // and the 17rem ceiling takes over.
  return (
    <Image
      src={item.src}
      alt={isPrimary ? item.alt : ""}
      fill
      sizes="(max-width: 425px) 64vw, 272px"
      className="object-cover"
      priority={isPrimary && item.first}
    />
  );
}

export default function HeroAdMarquee({ ads }) {
  if (!ads?.length) return null;
  const track = [...ads, ...ads];

  return (
    <div
      className="group w-full overflow-hidden py-1"
      style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
    >
      {/* Pauses on hover so a specific ad can be looked at. */}
      <div className="animate-hero-marquee flex w-max group-hover:[animation-play-state:paused]">
        {track.map((item, i) => (
          <div key={`${item.id ?? item.src}-${i}`} className="shrink-0 pr-3">
            {/* One fluid size instead of a 12rem phone card and a 15rem tablet
                one. The card was a flat 192px on every phone, so the bigger the
                screen the more of the fold went to empty paper around it — and
                the strip has to start late enough to still break the fold, so
                that empty paper could not be spent anywhere else.

                ⚠️ THE CEILING IS WHAT MATTERS AND THE FLOOR BARELY DOES, because
                the two ends of this clamp are read on screens with opposite
                constraints.

                On a phone the strip's TOP is pinned at 75% of the viewport by
                the left column's anchor, and the viewport bottom does the
                cutting, so the visible band is a fixed 201px at 360, 212px at
                390 and 240px at 440 NO MATTER WHAT THIS SAYS. Height above that
                is spent below the fold. What a bigger number actually buys on a
                phone is WIDTH — the card is square, so 64vw to 68vw is a wider,
                more legible crop of each ad — and what it costs is depth of
                crop: 36px of the card fell below the fold at 15rem and 53px does
                at 19rem. That is the whole trade on a phone, and it is why the
                vw factor moved a little and not a lot.

                On a tablet and a desktop nothing crops, so the ceiling is the
                real size of the picture: 15rem showed 248px of ad, 19rem shows
                312px. That is where this change was actually asked for and it
                is the number that moved most.

                ⚠️ 4:5, NOT SQUARE, AND ONLY THE WIDTH IS SET. The height comes
                from aspect-[4/5], which is the ratio a Meta feed ad is actually
                served at — a square strip was showing ads in a shape the
                platform does not use, on a page whose whole subject is that
                platform.

                The ratio is why the width ceiling came DOWN to 17rem after
                going up. At 4:5 every pixel of width costs 1.25 of height, so
                the 19rem that was right for a square makes a 380px card: the
                chat demo under it lands at 111% of a 768px tablet's fold and
                131% of a phone's, and the desktop strip drops to 1.7 cards
                across, at which point it stops reading as a strip of many and
                starts reading as two big pictures. 17rem holds the tablet at
                107% and keeps 2.5 cards on screen.

                64vw is chosen so no phone ever gets a NARROWER card than the
                square one it replaced: 230px at 360, 250 at 390, 272 at 440,
                against a flat 230-240 before. Every screen gets a bigger
                picture in both directions; the phones just pay for the extra
                height below the fold, which is the same trade as above. */}
            <div className="relative aspect-[4/5] w-[clamp(12rem,64vw,17rem)] overflow-hidden rounded-xl border border-ink/10 bg-white shadow-sm shadow-ink/5">
              <MarqueeCard
                item={{ ...item, first: i === 0 }}
                isPrimary={i < ads.length}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
