import { SIGNUP } from "@/content/signup";
import RisingTiles from "./RisingTiles";
import StatsRow from "./StatsRow";

/**
 * The left two thirds: a claim, the work, and the numbers under it.
 *
 * The wall is penned into the middle band, not run behind the whole column.
 * Full-bleed, the tiles pass under the headline and the stats, and text on top
 * of moving pictures is unreadable except at the moment you happen to
 * screenshot it.
 *
 * The band takes whatever height is left over rather than a fixed one, so this
 * column ends level with the form beside it at any viewport instead of inventing
 * a scrollbar on short screens.
 *
 * Hidden below lg: the form is what the visitor came for, and a wall of
 * decoration above it pushes the email field off the screen.
 */
export default function ProofColumn() {
  return (
    <div className="relative hidden h-full min-h-0 flex-col overflow-hidden bg-sand px-10 py-14 lg:flex xl:px-14">
      <header className="mx-auto max-w-xl shrink-0 text-center">
        {/* h2, not h1: the form owns the h1, and it is the only half that
            renders below lg. */}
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
