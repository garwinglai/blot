import { BEFORE_AFTER_V2 } from "@/content/landing-v2";
import BeforeColumn from "./BeforeColumn";
import AfterColumn from "./AfterColumn";

// The crux of the pitch, straight after the logo band and before How It Works.
//
// ⚠️ The two columns are NOT meant to balance. A pile of unanswered questions
// against one card with one decision on it — the difference in shape is the
// argument, and it lands before a word is read. Equalising them would delete the
// point of the section.
//
// ⚠️ items-START, not items-center. Centring vertically is what made the two
// column headings sit at different heights — the shorter side floated down and
// the reader had to hunt for where each half began. Both sides now start on the
// same line, and the left column simply ends sooner, which is the asymmetry the
// section is arguing for anyway.
export default function BeforeAfterV2() {
  const { title, before, after } = BEFORE_AFTER_V2;

  return (
    // min-h-screen because this section IS the pitch: it gets a whole screen
    // rather than sharing one with whatever is above or below it. Centred
    // inside that, so on a tall display the argument sits in the middle of the
    // view instead of pinned to the top with a hole under it. On a phone the
    // content is taller than the screen anyway and the rule costs nothing.
    //
    // ⚠️ The padding is deliberately SMALL for a section this important, and it
    // does NOT grow at md. With min-h-screen and items-center, generous padding
    // buys nothing on a tall display — the centring already provides the air —
    // and on a 720px laptop it is pure overflow. py-28 was 224px of the 961px
    // this section used to stand at, which is why it could not fit a laptop.
    //
    // The whole section needs ~704px against a 720px laptop viewport. A md:py-16
    // bump costs 32px and a md:mb-10 costs 8, which together put 1280x720 back
    // over the line. Anything added here comes straight out of the fit, so
    // measure before growing it.
    //
    // The heading is deliberately SMALLER than the payoff lines at the foot of
    // each column. It is signposting; they are the sale. It is also set at 35%
    // ink for the same reason, with only "before" and "after" at full weight.
    <section className="relative z-20 flex min-h-screen items-center bg-paper px-6 py-8">
      <div className="mx-auto w-full max-w-5xl">
        {/* No eyebrow. The title says what the section is, and a category label
            above it would be the third thing to read before the argument starts.

            The base weight is light and the base colour is faded; only the two
            quoted words are ink and bold. So the line reads as its own summary —
            the eye lands on "before" and "after" first and picks up the grammar
            around them second, which is the order the reader needs them in. */}
        {/* ⚠️ TWO SPACING FACTS, BOTH MEASURED, BOTH LOAD-BEARING.
            
            BELOW lg the columns STACK, and the three blocks share one 64px
            rhythm — title to first column, first column to second. It was 24px
            against 47, which put the title nearer to "Without Blot" than the two
            halves were to each other, so it read as that column's heading.

            FROM lg the columns are side by side, there is no vertical gap between
            them to lose to, and the section has a hard 720px laptop budget to
            live inside — so it drops back to mb-10. Bigger there costs the fit
            and buys nothing.

            Centred at EVERY width. It is the one element that belongs to both
            halves, and centring is what separates it from two columns that are
            themselves flush left — it reads as the thing above them rather than
            as the first line of the first one. */}
        <div className="mb-16 text-center lg:mb-10">
          <h2 className="text-[26px] font-normal tracking-tight text-ink/35 md:text-[32px]">
            {title.map((seg, i) =>
              seg.strong ? (
                <span key={i} className="font-bold text-ink">
                  {seg.text}
                </span>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </h2>
        </div>

        {/* gap-16 stacked, because a phone reads this as three blocks in a
            column and 48px was not enough air to tell where one ended. From lg
            the columns sit side by side and gap-14 is a HORIZONTAL gutter, which
            is a different measurement doing a different job. */}
        <div className="grid items-start gap-16 lg:grid-cols-2 lg:gap-14">
          <BeforeColumn {...before} />
          <AfterColumn {...after} />
        </div>
      </div>
    </section>
  );
}
