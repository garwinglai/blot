import Image from "next/image";

// Both edges feather out so ads slide in and out of view instead of getting
// clipped. The visible band is the middle ~64% of the track.
const EDGE_FADE =
  "linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%)";

// The track holds the list twice so the -50% translate lands on the duplicate
// and the loop reads as one continuous pan. Spacing is padding on each cell,
// not flex gap: gap would leave a half-gap remainder at the seam and the loop
// would visibly stutter once per cycle.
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
        {track.map((ad, i) => (
          <div key={`${ad.src}-${i}`} className="shrink-0 pr-3">
            {/* One fluid size instead of a 12rem phone card and a 15rem tablet
                one. The card was a flat 192px on every phone, so the bigger the
                screen the more of the fold went to empty paper around it — and
                the strip has to start late enough to still break the fold, so
                that empty paper could not be spent anywhere else. Sized against
                the viewport it reaches the old 15rem at 375px and holds there,
                which fills the fold with the ads themselves on a big phone and
                leaves the tablet and desktop card exactly the size it was. */}
            <div className="relative h-[clamp(12rem,64vw,15rem)] w-[clamp(12rem,64vw,15rem)] overflow-hidden rounded-xl border border-ink/10 bg-white shadow-sm shadow-ink/5">
              <Image
                src={ad.src}
                alt={i < ads.length ? ad.alt : ""}
                fill
                sizes="240px"
                className="object-cover"
                priority={i === 0}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
