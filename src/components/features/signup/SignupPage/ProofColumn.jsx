import { SIGNUP } from "@/content/signup";
import RisingTiles from "./RisingTiles";
import StatsRow from "./StatsRow";

/**
 * The left two thirds: a claim, the work, and the numbers under it.
 *
 * ⚠️ THE WALL IS PENNED INTO THE MIDDLE BAND, not run behind the whole column.
 * Full-bleed, the tiles pass under the headline and the stats, and text sitting
 * on top of moving pictures is unreadable at every moment except the ones you
 * happened to screenshot. Boxed, the motion has a top and a bottom edge to
 * dissolve against and the two pieces of type sit on still ground.
 *
 * The band takes whatever height is left over rather than a fixed one, so this
 * column ends level with the form beside it at any viewport instead of inventing
 * a scrollbar on short screens.
 *
 * ⚠️ HIDDEN BELOW lg. This is the half that can go: on a laptop or a phone the
 * form is what the visitor came for, and a wall of decoration above it pushes
 * the email field off the screen. It is proof, not the product.
 */
export default function ProofColumn() {
  return (
    <div className="relative hidden h-full min-h-0 flex-col overflow-hidden bg-sand px-10 py-14 lg:flex xl:px-14">
      <header className="mx-auto max-w-xl shrink-0 text-center">
        {/* ⚠️ h2, not h1. The form owns the h1: it is the page's purpose and it
            is the only half that renders below lg. An h1 that disappears on a
            laptop leaves the page headless on exactly the widths where most
            visitors arrive. */}
        <h2 className="text-balance text-[30px] font-bold leading-[1.15] tracking-tight text-ink xl:text-[36px]">
          {SIGNUP.headline}
        </h2>
      </header>

      <div className="relative my-10 min-h-0 flex-1">
        <RisingTiles tiles={SIGNUP.tiles} />
      </div>

      <div className="shrink-0 border-t border-silver/30 pt-8">
        <StatsRow stats={SIGNUP.stats} />
      </div>
    </div>
  );
}
