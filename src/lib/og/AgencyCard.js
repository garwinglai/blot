import { WORDMARK_DATA_URI } from "./wordmarkDataUri";
import { ChatPreview } from "./ChatPreview";
import { SAND, INK, GradientBar } from "./tokens";

// The default share card, used by every page that doesn't make a claim of its
// own. Two columns: who Blot is on the left, Blot doing the job on the right.
//
// ⚠️ THE RIGHT COLUMN IS THE WHOLE POINT — DON'T DROP IT FOR A CLEANER CARD.
// The wordmark and a tagline (which is all this card used to be) say nothing an
// AI ads startup couldn't say, and the audience is already running their own
// ads and being pitched by agencies. Showing one turn of real reasoning is the
// only part a competitor can't copy into their own card by editing a string.
export function AgencyCard() {
  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: 56,
        padding: 64,
        backgroundColor: SAND,
        position: "relative",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: 400 }}>
        <img src={WORDMARK_DATA_URI} width={352} height={108} alt="Blot" />
        <div
          style={{
            display: "flex",
            // ⚠️ NARROWER THAN THE COLUMN ON PURPOSE. At the full 400 the line
            // breaks as "I'm your entire ad / agency.", splitting the one noun
            // phrase a reader needs whole. 340 pushes the break a word earlier.
            width: 340,
            marginTop: 30,
            fontSize: 44,
            lineHeight: 1.15,
            color: INK,
            letterSpacing: "-0.02em",
          }}
        >
          I’m your entire ad agency.
        </div>
      </div>
      <ChatPreview />
      <GradientBar />
    </div>
  );
}
