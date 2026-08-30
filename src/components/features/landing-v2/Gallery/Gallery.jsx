import { GALLERY } from "@/content/gallery";
import AiGeneratedPill from "../AiGeneratedPill";
import GalleryRow from "./GalleryRow";

/**
 * Twelve ads Blot made, in two rows panning against each other.
 *
 * It sits directly under the showcase, and the two sections do different jobs on
 * purpose. The showcase answers "what does the workspace DO" with one scene at a
 * time and a lot of reading. This answers "what comes OUT of it" with no reading
 * at all, which is the question a reader has right after watching four scenes of
 * an interface. Range is the entire argument, so the section is a quantity of
 * work rather than a hero example.
 *
 * ⚠️ THE ROWS ARE SPLIT ODD/EVEN, NOT FIRST-SIX/LAST-SIX. The list in
 * content/gallery.js alternates product business, service business, all the way
 * down; slicing it in half would put every product ad in row one and every
 * service ad in row two, so a reader who only watches the top row concludes this
 * is a tool for ecommerce. Taking every other item keeps both kinds in both rows.
 *
 * ⚠️ NO CAROUSEL, NO ARROWS, NO DOTS. A control implies there is a specific
 * thing to find and rewards hunting for it; there is not, and it does not. The
 * rows pan on their own, they pause when a cursor lands on one, and that is the
 * entire interaction budget this section deserves.
 */
export default function Gallery() {
  const { title, sub, disclosure, items } = GALLERY;
  const rowA = items.filter((_, i) => i % 2 === 0);
  const rowB = items.filter((_, i) => i % 2 === 1);

  return (
    // bg-sand, where the showcase above it is bg-paper. The band change is what
    // stops this reading as more of the section before it — and sand is the
    // page's sunken surface, which is the right ground for pictures sitting ON
    // something rather than printed on the page.
    <section className="relative z-20 overflow-hidden bg-sand py-16 md:py-24">
      {/* ⚠️ THE HEADING IS PADDED, THE ROWS ARE NOT. Rows have to run edge to
          edge or the pan reads as a widget in a box instead of a wall of work
          going past a window, so the px-6 every other section puts on its
          <section> lives on the header block here instead. */}
      <div className="mx-auto w-full max-w-5xl px-6">
        {/* ⚠️ TWO SPANS WITH A REAL SPACE BETWEEN THEM, NOT A <br> AND A MARGIN.
            The first pass broke the line with `<br className="sm:hidden">` and
            reopened the gap on desktop with `ml-2`, which looks identical and
            reads as "Every ad herewas made by Blot" — the accessible name is
            textContent, and a margin is not a space. block/inline does the same
            job in CSS and leaves a real space character in the DOM. */}
        <h2 className="text-center text-[26px] font-bold leading-tight tracking-tight text-ink md:text-4xl">
          <span className="block sm:inline">{title[0]}</span>{" "}
          <span className="block sm:inline">{title[1]}</span>
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-balance text-center text-[15px] leading-snug text-ink/70 md:mt-4 md:text-[17px]">
          {sub}
        </p>
      </div>

      <div className="mt-10 flex flex-col gap-4 md:mt-14 md:gap-6">
        <GalleryRow items={rowA} priority />
        <GalleryRow items={rowB} reverse />
      </div>

      {/* ⚠️ THE DISCLOSURE IS PART OF THE SECTION, NOT A FOOTNOTE UNDER THE PAGE.
          Twelve photorealistic frames with people in them sit two screens below
          three real testimonials with real faces, and the reader has to be able
          to tell which is which without being told twice. Same pill the canvas
          panel uses, so it reads as the product's own disclosure rather than as
          legal text bolted onto a marketing band. */}
      {/* Stacks on a phone. Side by side at 390px the pill gives up width first
          and breaks "AI generated" onto two lines inside its own chip, which
          reads as a rendering fault rather than as a label. */}
      <div className="mx-auto mt-8 flex w-full max-w-5xl flex-col items-center justify-center gap-2 px-6 sm:flex-row md:mt-10">
        <AiGeneratedPill className="shrink-0 opacity-70" />
        <p className="text-center text-[12px] text-slate md:text-[13px]">{disclosure}</p>
      </div>
    </section>
  );
}
