import Image from "next/image";

// Both edges feather out so tiles slide in and out of view instead of being
// clipped mid-ad. Copied from HeroAdMarquee rather than shared: the hero's band
// is a fold-height strip with its own reasons for every number, and one "marquee
// utilities" module that both import would couple two things that only look
// alike.
const EDGE_FADE =
  "linear-gradient(to right, transparent 0%, #000 8%, #000 92%, transparent 100%)";

/**
 * One row of the gallery, panning.
 *
 * ⚠️ THE TRACK IS THE LIST TWICE AND THE TRANSLATE IS -50%, which is the whole
 * trick: the animation ends on the duplicate of the frame it started on, so the
 * loop has no seam. Spacing is padding on each cell rather than a flex gap,
 * because a gap leaves a half-gap remainder at the join and the strip hitches
 * once per cycle.
 *
 * ⚠️ ONLY THE FIRST COPY IS READ ALOUD. The duplicate exists for the eye, not
 * for a screen reader, so its tiles carry `alt=""` and `aria-hidden`. Without
 * that the section announces twenty-four ads when it contains twelve.
 *
 * ⚠️ `overflow-x-auto` UNDER REDUCED MOTION. The CSS stops the animation for
 * readers who ask for that, and a stopped track is wider than the screen — so
 * without a scroll affordance those readers get four tiles and no way to reach
 * the other eight. This is the fallback, not decoration.
 */
export default function GalleryRow({ items, reverse = false, priority = false }) {
  const track = [...items, ...items];

  return (
    <div
      className="w-full overflow-hidden motion-reduce:overflow-x-auto"
      style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
    >
      {/* Pauses on hover so one ad can actually be looked at. The pause is on
          this element rather than a parent group, so hovering row one does not
          freeze row two — stopping both at once reads as the page hanging. */}
      <div
        className={`flex w-max items-stretch hover:[animation-play-state:paused] ${
          reverse ? "animate-gallery-marquee-reverse" : "animate-gallery-marquee"
        }`}
      >
        {track.map((item, i) => {
          const isOriginal = i < items.length;
          return (
            <div
              key={`${item.id}-${i}`}
              className="shrink-0 pr-3 md:pr-4"
              aria-hidden={isOriginal ? undefined : "true"}
            >
              {/* ⚠️ HEIGHT IS THE KNOB, WIDTH FOLLOWS THE RATIO. Every tile is a
                  4:5 static feed ad, so fixing the height keeps the row a clean
                  band and lets the ads be the only thing varying inside it.
                  13rem on a phone is 166px wide, which is where the headline
                  inside the ad is still readable; 17rem on desktop. */}
              <div className="relative h-52 w-[10.4rem] overflow-hidden rounded-xl border border-ink/10 bg-card shadow-sm shadow-ink/5 md:h-68 md:w-[13.6rem]">
                <Image
                  src={`/landing/gallery/${item.id}.webp`}
                  alt={isOriginal ? item.alt : ""}
                  fill
                  sizes="(min-width: 768px) 218px, 166px"
                  className="object-cover"
                  priority={priority && i === 0}
                />
              </div>
              {/* ⚠️ THE CAPTION SITS OUTSIDE THE PICTURE, NOT ON IT. Laid over
                  the ad it competes with the ad's own headline — two pieces of
                  type in one frame, one of which is the product's work and one
                  of which is ours. Underneath, it reads as a museum label, which
                  is exactly the relationship. */}
              <p className="mt-2 w-[10.4rem] md:w-[13.6rem]">
                <span className="block truncate text-[12px] font-medium text-ink md:text-[13px]">
                  {item.category}
                </span>
                <span className="block truncate text-[11px] text-slate md:text-[12px]">
                  {item.shot}
                </span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
