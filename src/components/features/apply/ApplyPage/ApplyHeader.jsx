import Image from "next/image";
import Link from "next/link";

/**
 * The wordmark, top left, and nothing else.
 *
 * ⚠️ Links to "/", not to an absolute URL. An absolute href would force a full
 * document load and break on a preview deployment or localhost by walking the
 * visitor off the build they are looking at.
 *
 * ⚠️ It is the only way off this page above the fold, so it stays a real link
 * rather than a decorative mark: someone who arrives from an ad with no idea
 * who Blot is needs one click to go find out.
 *
 * Both wordmarks ship and `.logo-light` / `.logo-dark` in globals.css picks off
 * the `.dark` class the route sets before first paint, same as TopNav, so the
 * mark is never briefly the wrong colour on load.
 */
export default function ApplyHeader() {
  return (
    // ⚠️ max-w-7xl, the same box TopNav uses, not the max-w-2xl of the text
    // column below it. Aligned to the reading column the mark would sit a
    // quarter of the way into the screen instead of at the page's top left.
    <header className="mx-auto w-full max-w-7xl px-6 pt-6 pb-2">
      <Link href="/" className="inline-block transition-opacity hover:opacity-80" aria-label="Blot home">
        <Image
          src="/logo/wordmark-primary.png"
          alt="Blot"
          width={110}
          height={34}
          priority
          className="logo-light h-7 w-auto"
        />
        <Image
          src="/logo/wordmark-secondary.png"
          alt="Blot"
          width={110}
          height={34}
          priority
          className="logo-dark h-7 w-auto"
        />
      </Link>
    </header>
  );
}
