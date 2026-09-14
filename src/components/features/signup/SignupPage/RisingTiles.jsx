import Image from "next/image";
import { AnalysisTile, PlanTile } from "./WideTiles";

/**
 * Three columns of Blot's own output, rising past the reader.
 *
 * The proof is the work, not a testimonial: the left half shows Blot's own
 * ads, page reads and campaign decisions rather than review cards, since a
 * wall of quotes we cannot source would lose the reader this page is for.
 *
 * The wall never stops and never arrives: no pause on hover, no click target.
 * It is texture behind a form, not something a visitor should try to catch.
 * The landing page's marquee does pause on hover, because there the strip is
 * the content.
 *
 * Each column holds its tiles twice and travels exactly -50%, so the second
 * copy lands where the first began and there is no seam. See the `rise`
 * keyframes in globals.css for the three speeds.
 */

// The offsets are negative so each column starts part-way through its own
// track. Starting all three at 0 would put every seam across the fold at the
// same instant on load, the one moment a visitor is certain to be looking.
const COLUMNS = [
  { speed: "animate-rise-a", offset: -40 },
  { speed: "animate-rise-b", offset: -260 },
  { speed: "animate-rise-c", offset: -140 },
];

const MASK = {
  tall: "linear-gradient(to bottom, transparent 0%, #000 12%, #000 55%, transparent 100%)",
  compact: "linear-gradient(to bottom, transparent 0%, #000 7%, #000 84%, transparent 100%)",
};

function Tile({ tile }) {
  if (tile.kind === "analysis") return <AnalysisTile {...tile} />;
  if (tile.kind === "plan") return <PlanTile {...tile} />;

  return (
    <div className="relative aspect-[4/5] overflow-hidden rounded-lg border border-silver/20">
      <Image
        src={tile.src}
        alt=""
        fill
        sizes="280px"
        className="object-cover"
      />
    </div>
  );
}

/** Deals the tiles round-robin so each column gets a mix of tall and wide. */
function dealColumns(tiles, count) {
  const columns = Array.from({ length: count }, () => []);
  tiles.forEach((tile, i) => columns[i % count].push(tile));
  return columns;
}

/**
 * @param {number} count - how many columns. 3 on the desktop half, 2 in the
 *   phone band, where three columns of a 4:5 tile leaves each one about 100px
 *   wide and the pictures stop being pictures.
 * @param {string} tileClass - the column width. Fixed on desktop so the wall
 *   stays the same size as the page grows; `flex-1` on a phone so two columns
 *   divide whatever the screen actually gives them.
 */
export default function RisingTiles({ tiles, count = 3, tileClass = "w-[15rem] shrink-0", compact = false }) {
  const columns = dealColumns(tiles, count);

  return (
    // The fade is a mask, not gradient overlays: an overlay would have to be
    // painted in the ground's colour, pinning this to one background. A mask
    // dissolves the tiles themselves and works on any ground.
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        // The fade needs real room to dissolve in, or tiles read as guillotined
        // at the band edge instead of receding. The top can be tighter because
        // tiles enter there: a hard edge on the way in is a reveal, the same
        // edge on the way out is a crop.
        //
        // The percentages are not portable across heights, which is what
        // `compact` is for: the same stops that fade gently over the tall
        // column would leave the short phone band reading as fog rather than
        // pictures.
        WebkitMaskImage: MASK[compact ? "compact" : "tall"],
        maskImage: MASK[compact ? "compact" : "tall"],
      }}
    >
      <div className="flex h-full justify-center gap-3 px-4 lg:gap-4 lg:px-8">
        {columns.map((column, i) => (
          <div key={i} className={`overflow-hidden ${tileClass}`}>
            <div
              className={`flex flex-col gap-4 ${COLUMNS[i].speed}`}
              style={{ marginTop: COLUMNS[i].offset }}
            >
              {[...column, ...column].map((tile, j) => (
                <Tile key={`${tile.src ?? tile.verdict ?? tile.goal}-${j}`} tile={tile} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
