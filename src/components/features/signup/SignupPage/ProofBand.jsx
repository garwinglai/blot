import { SIGNUP } from "@/content/signup";
import RisingTiles from "./RisingTiles";
import StatsRow from "./StatsRow";

/**
 * The phone version of the proof half: the bottom third of the screen.
 *
 * ⚠️ IT IS THE TOP THIRD AND THE FORM IS THE BOTTOM TWO (user call 2026-08-30;
 * it was the other way round first). A third of the screen is small enough that
 * it reads as a masthead over the form rather than as a wall in front of it, and
 * the form still opens fully on screen underneath. The rule is a BOTTOM border
 * for the same reason: it closes the band off from the form below it.
 *
 * ⚠️ The form stays FIRST in the source and is moved by `order` — see
 * SignupPage. This band's title is an h2 and must not be read before the form's
 * h1, whatever the paint order says.
 *
 * ⚠️ TWO COLUMNS, ADS ONLY. Three columns of a 4:5 tile inside 342px of usable
 * width leaves each one about 100px across, at which point the pictures stop
 * being pictures — and these are the argument. The wide tiles (a landing page
 * read, a campaign decision) are dropped rather than squeezed: an AnalysisTile
 * at this width has roughly 65px left for its verdict after the wireframe, which
 * is not a card, it is a hint that one exists. They still carry the desktop half.
 *
 * ⚠️ THIS BAND IS THE 1fr ROW, SO EVERY PIXEL ADDED HERE COSTS THREE OF PAGE
 * HEIGHT. The rows are 1fr/2fr against min-h-screen, so the container grows to
 * 3x whatever this needs — the form row has slack, this one has none. Measured
 * at 390x844 the band is 281px inside a 281px row. The extra top padding for the
 * title was paid for by taking it out of `pb` and the wall's margins, not by
 * adding it: adding 8px here made the page 862 tall and pushed the last stats
 * row under the fold.
 *
 * The wall itself takes whatever is left after the title and the numbers, rather
 * than a fixed height that clips on a small phone and floats on a large one.
 */
export default function ProofBand() {
  const ads = SIGNUP.tiles.filter((tile) => tile.kind === "ad");

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border-b border-silver/30 bg-sand px-6 pb-2 pt-6 lg:hidden">
      <h2 className="shrink-0 text-balance text-center text-[19px] font-bold leading-tight tracking-tight text-ink">
        {SIGNUP.headline}
      </h2>

      <div className="relative my-2 min-h-[6rem] flex-1">
        <RisingTiles tiles={ads} count={2} tileClass="min-w-0 flex-1" compact />
      </div>

      <div className="shrink-0">
        <StatsRow stats={SIGNUP.stats} compact />
      </div>
    </div>
  );
}
