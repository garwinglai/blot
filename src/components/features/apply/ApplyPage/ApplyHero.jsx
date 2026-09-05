import { APPLY } from "@/content/apply";

/**
 * The offer, the term, and the two gates.
 *
 * ⚠️ THE GATES ARE UP HERE, NOT DOWN BY THE FORM. "US based" and "product
 * business" disqualify most of the internet, and someone who reads three
 * sections and fills in six fields before learning they were never eligible has
 * been wasted, and knows it. Stating them in the first screen costs us nothing
 * but applications we would have thrown away.
 *
 * The CTA is an anchor to #apply-form rather than a button with a handler.
 * Scrolling to a form on the same page is what an href does, and it keeps
 * working with JavaScript still loading, which is exactly when an impatient
 * visitor from an ad taps it.
 */
export default function ApplyHero() {
  return (
    <section className="pt-10 pb-14 sm:pt-16">
      <p className="text-sm font-medium tracking-wide text-plum">{APPLY.hero.eyebrow}</p>

      <h1 className="mt-4 text-[34px] font-bold leading-[1.1] tracking-tight text-ink sm:text-[46px]">
        {APPLY.hero.title}
      </h1>

      <p className="mt-5 text-[17px] leading-relaxed text-slate sm:text-lg">{APPLY.hero.sub}</p>

      {/* Two facts, not badges. No icons: a checkmark next to "US based business"
          adds nothing a reader did not already get from the words. */}
      <ul className="mt-7 flex flex-wrap gap-x-3 gap-y-2">
        {APPLY.hero.gates.map((gate) => (
          <li
            key={gate}
            className="rounded-full border border-silver/40 px-3 py-1 text-sm text-slate"
          >
            {gate}
          </li>
        ))}
      </ul>

      <a
        href="#apply-form"
        className="mt-9 inline-flex items-center justify-center rounded-md bg-plum px-6 py-3 text-base font-medium text-on-plum transition-colors hover:bg-plum/90"
      >
        {APPLY.hero.cta}
      </a>
    </section>
  );
}
