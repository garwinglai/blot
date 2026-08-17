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

  return (
    <Image
      src={item.src}
      alt={isPrimary ? item.alt : ""}
      fill
      sizes="240px"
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
                that empty paper could not be spent anywhere else. Sized against
                the viewport it reaches the old 15rem at 375px and holds there,
                which fills the fold with the ads themselves on a big phone and
                leaves the tablet and desktop card exactly the size it was. */}
            <div className="relative h-[clamp(12rem,64vw,15rem)] w-[clamp(12rem,64vw,15rem)] overflow-hidden rounded-xl border border-ink/10 bg-white shadow-sm shadow-ink/5">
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
