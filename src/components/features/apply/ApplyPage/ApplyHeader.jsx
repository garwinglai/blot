import Image from "next/image";
import Link from "next/link";

/**
 * The wordmark, top left, and nothing else.
 *
 * ⚠️ IT LINKS TO "/", NOT TO "https://www.blot.dev". Those are the same
 * destination — this page IS on blot.dev — but the absolute URL would force a
 * full document load, throw away the client cache, and break the moment this is
 * opened on a preview deployment or localhost, where it would walk the visitor
 * off the build they are looking at. The relative href is how you get "clicking
 * the logo goes to blot.dev" correctly.
 *
 * ⚠️ IT IS ALSO THE ONLY WAY OFF THIS PAGE ABOVE THE FOLD, which is deliberate
 * and is why it is a real link rather than a decorative mark. Someone who arrives
 * from an ad with no idea who Blot is needs one click to go and find out, or they
 * bounce instead of applying. Every other exit was removed with the nav.
 *
 * Both wordmarks ship and `.logo-light` / `.logo-dark` in globals.css picks off
 * the `.dark` class the route sets before first paint. Same pattern as TopNav and
 * SidebarLogo: a CSS swap rather than a JS one, so the mark is never briefly the
 * wrong colour on load.
 */
export default function ApplyHeader() {
  return (
    // ⚠️ max-w-7xl, THE SAME BOX TopNav USES, NOT the max-w-2xl of the text
    // column below it. Aligned to the reading column the mark sits about a
    // quarter of the way into a desktop screen, which reads as "above the
    // article" rather than as the site's logo, and puts it somewhere it is on no
    // other page. Top left means the page's top left.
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
