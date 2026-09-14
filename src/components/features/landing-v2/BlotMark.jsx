import Image from "next/image";

/**
 * The Blot mark, inline, at whatever size the caller asks for.
 *
 * ⚠️ Renders both marks and lets CSS pick. `/logo/primary.svg` is the ink mark,
 * which is unreadable on a dark card. `.logo-light` / `.logo-dark` in
 * globals.css show the right one off the `.dark` class the route sets before
 * paint, so the swap costs no JavaScript and never flashes the wrong mark.
 *
 * unoptimized because these are 2KB SVGs: routing them through the image
 * optimizer costs a request and a cache entry to save nothing.
 */
export default function BlotMark({ size = 14, className = "", alt = "Blot" }) {
  // ⚠️ `alt` is written out on both, not spread in from a shared object, or
  // jsx-a11y cannot see it and warns on every render site.
  //
  // Only one of the two is ever in the accessibility tree: `display: none`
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
