// Same edge feathering as the ad strip above, so the two rows read as one
// system moving in opposite directions.
const EDGE_FADE =
  "linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%)";

// The moves strip: thin pills, each one a signal Blot caught and the call it
// made. Pans left to right, the opposite of the ad strip. Spacing is padding
// per cell, not flex gap, or the loop stutters at the seam.
export default function HeroMoveMarquee({ moves }) {
  if (!moves?.length) return null;
  const track = [...moves, ...moves];

  return (
    <div
      className="group w-full overflow-hidden"
      style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
    >
      {/* Pauses on hover so a pill can be read all the way through. */}
      <div className="animate-hero-marquee-reverse flex w-max group-hover:[animation-play-state:paused]">
        {track.map((m, i) => (
          <div key={`${m.signal}-${i}`} className="shrink-0 pr-2.5">
            <div className="flex items-center gap-2 whitespace-nowrap rounded-full border border-ink/10 bg-white/70 px-3.5 py-1.5 shadow-sm shadow-ink/5 backdrop-blur-sm">
              <span className="text-[13px] text-slate">{m.signal}</span>
              <span className="text-ink/35">→</span>
              <span className="text-[13px] font-medium text-ink">{m.move}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
