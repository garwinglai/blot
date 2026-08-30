import Image from "next/image";
import { AnalysisTile, PlanTile } from "./WideTiles";

/**
 * Three columns of Blot's own output, rising past the reader.
 *
 * ⚠️ THE PROOF IS THE WORK, NOT A TESTIMONIAL. The page this borrows its bones
 * from fills this half with review cards and logos. We do not have those yet,
 * and a wall of quotes we cannot source is the fastest way to lose the exact
 * reader this page is for. What we do have is the output — ads, page reads,
 * campaign decisions — so the left half shows that instead. It is the stronger
 * argument anyway: a stranger's opinion of the tool versus the tool's work.
 *
 * ⚠️ IT NEVER STOPS AND IT NEVER ARRIVES. No pause on hover, no click target,
 * nothing to read all the way. It is texture behind a form, and the moment a
 * tile becomes something a visitor wants to catch, this column is competing with
 * the one control the page exists for. The marquee on the landing page DOES
 * pause on hover, because there the strip is the content.
 *
 * How the loop works: each column holds its tiles twice and travels exactly
 * -50%, so the second copy lands where the first began and there is no seam.
 * See the `rise` keyframes in globals.css for why the three speeds are what
 * they are.
 */

// ⚠️ Speeds alone are not enough. Three columns starting at 0 put all three
// seams across the fold at the same instant on load, which is the one moment a
// visitor is certain to be looking. The offsets are negative so each column
// begins part-way through its own track rather than leaving a gap at the top.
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
    // ⚠️ The fade is a mask, not a pair of gradient overlays. Overlays would have
    // to be painted in the ground's colour, which pins this component to one
    // background and breaks the moment the surface under it changes. A mask
    // dissolves the tiles themselves and works on any ground.
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        // ⚠️ The bottom stop is 100%, not 96%, and it starts dissolving at 55%.
        // The first pass held solid to 72% and cleared at 96%, which gave the
        // fade about 90px to work in — not enough, so tiles read as guillotined
        // at the band edge rather than as receding. The top can be tighter
        // because tiles ENTER there: a hard edge on the way in is a reveal, the
        // same edge on the way out is a crop.
        //
        // ⚠️ THE PERCENTAGES ARE NOT PORTABLE ACROSS HEIGHTS, which is what
        // `compact` is for. The tall column is ~430px, so holding solid from 12%
        // to 55% leaves ~185px of unfaded tile. The phone band is ~110px, where
        // the same stops leave 48px — less than a quarter of one tile — and the
        // wall reads as fog rather than as pictures. The short band gets nearly
        // the whole height at full strength and just enough fade to soften both
        // edges.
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
