import { HERO_CHAT_PROMPTS } from "./heroChatContent";

// Top and bottom feather out, so a sentence rises INTO view and leaves through
// the top rather than appearing and vanishing at a hard edge. The band is the
// middle 64% of the strip, which matches the ad marquee above it — the two
// moving things in this column fade on the same fraction, so they read as one
// treatment rather than two effects.
const EDGE_FADE =
  "linear-gradient(to bottom, transparent 0%, #000 18%, #000 82%, transparent 100%)";

// The product's own mention colours, not new ones. A product mention glows in
// the real composer and an image mention is grape; borrowing both means the
// first thing a visitor learns about "@" and "#" is already true when they get
// inside. `nav-glow-text` carries its own animation, which is why the row it
// sits in has none of its own.
const TOKEN_CLASS = {
  product: "nav-glow-text font-medium",
  asset: "text-grape font-medium",
};

/*
 * The scrolling example prompts inside the hero composer.
 *
 * The track holds the list TWICE and translates -50%, so the second copy is
 * under the first at the moment the loop resets and the seam never shows. Same
 * trick as HeroAdMarquee, vertically.
 *
 * ⚠️ ROW HEIGHT IS FIXED AT 28px AND THE LOOP DEPENDS ON IT. -50% only lands on
 * the duplicate while both halves are exactly the same height, so a row that
 * wrapped would slide the seam into view once per cycle. `truncate` is the
 * guard: a sentence that outgrows its row is cut rather than allowed to break
 * the animation, which is a visible bug in one line instead of an invisible one
 * in all of them. Keep the strings short — see heroChatContent.
 *
 * 28px, down from 36px. At 36 a 13px sentence sat in nearly three times its own
 * height, so consecutive prompts read as separate events rather than as a list,
 * and only two ever shared the window. The leading is still 2.15x the type,
 * which is loose for a paragraph and right for a stack of one-liners that have
 * to stay legible while they move.
 *
 * The viewport is three rows tall, not one and not two. One row means a sentence
 * is only ever arriving or leaving and never simply sitting there, which the eye
 * reads as a ticker to be watched. Three means the middle line sits fully clear
 * of the fade with a neighbour on each side, so the reader sees prompts as a set
 * — the whole point of showing six of them.
 *
 * ⚠️ THE ROW IS A BLOCK WITH leading-9, NOT A FLEX ROW. It was flex-with-
 * items-center, which is the obvious way to centre one line in a fixed 36px box
 * and it silently ATE THE SPACES around every token: flex makes each span a flex
 * item, and the trailing space in "Why is " is trailing whitespace in its own
 * box, so it collapses to nothing and the card reads "Why is@Recovery
 * Balmlosing money?". A line-height equal to the row height centres the text
 * just as well and leaves the spans inline, where a space between two of them is
 * still a space.
 */
export default function HeroChatPrompts() {
  const track = [...HERO_CHAT_PROMPTS, ...HERO_CHAT_PROMPTS];

  return (
    <div
      className="h-[84px] overflow-hidden"
      style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
    >
      <div className="animate-hero-prompts">
        {track.map((line, i) => (
          <p
            key={i}
            className="h-7 truncate text-[13px] leading-7 text-cream/55"
          >
            {line.map((seg, j) =>
              seg.kind ? (
                <span key={j} className={TOKEN_CLASS[seg.kind]}>
                  {seg.t}
                </span>
              ) : (
                <span key={j}>{seg.t}</span>
              )
            )}
          </p>
        ))}
      </div>
    </div>
  );
}
