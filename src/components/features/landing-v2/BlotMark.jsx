import Image from "next/image";

/**
 * The Blot mark, inline, at whatever size the caller asks for.
 *
 * ⚠️ IT RENDERS BOTH MARKS AND LETS CSS PICK. `/logo/primary.svg` is the ink
 * mark and it disappeared completely once the landing page went dark — it was
 * being drawn in near-black on a near-black card in three places at once (the
 * hero plan card, the hero analysis card, and the Blot avatar in the showcase
 * chat). `.logo-light` / `.logo-dark` in globals.css show the right one off the
 * `.dark` class the route sets before paint, so the swap costs no JavaScript
 * and never flashes the wrong mark.
 *
 * This exists so that pattern lives in ONE place. It was about to be pasted
 * into three components, and the next person to add an inline mark would have
 * pasted it a fourth time and got it wrong.
 *
 * unoptimized because these are 2KB SVGs: routing them through the image
 * optimizer costs a request and a cache entry to save nothing.
 */
export default function BlotMark({ size = 14, className = "", alt = "Blot" }) {
  // ⚠️ `alt` is written out on both, not spread in from a shared object. Passed
  // through a spread, jsx-a11y cannot see it and warns on every render site —
  // and a lint warning nobody can act on is how real ones start getting ignored.
  //
  // Only ONE of the two is ever in the accessibility tree: `display: none`
  // removes the other outright, so a screen reader hears the mark once, not
  // twice. Pass alt="" where adjacent text already names the speaker.
  return (
    <>
      <Image
        src="/logo/primary.svg"
        alt={alt}
        width={size}
        height={size}
        unoptimized
        className={`logo-light ${className}`}
      />
      <Image
        src="/logo/primary_white.svg"
        alt={alt}
        width={size}
        height={size}
        unoptimized
        className={`logo-dark ${className}`}
      />
    </>
  );
}
