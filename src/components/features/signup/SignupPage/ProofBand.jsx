import { SIGNUP } from "@/content/signup";
import RisingTiles from "./RisingTiles";
import StatsRow from "./StatsRow";

/**
 * The phone version of the proof half: the top third of the screen, above the
 * form. A bottom border closes the band off from the form below it.
 *
 * The form stays first in the source and is moved by `order` (see SignupPage).
 * This band's title is an h2 and must not be read before the form's h1,
 * whatever the paint order says.
 *
 * Two columns of ad tiles, not three: a third column leaves each tile too
 * narrow to read as a picture. Wide tiles (landing page read, campaign
 * decision) are dropped rather than squeezed; they still carry the desktop
 * half.
 *
 * This band is the 1fr row against a 1fr/2fr grid on min-h-screen, so any
 * height added here costs 3x that in page height. Give the wall whatever
 * space is left after the title and numbers rather than a fixed height, or it
 * clips on a small phone and floats on a large one.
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
