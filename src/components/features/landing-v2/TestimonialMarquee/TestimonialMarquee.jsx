import { TESTIMONIALS } from "@/content/landing-v2";

function TestimonialCard({ quote, name, brand }) {
  return (
    <div className="shrink-0 w-[320px] md:w-[360px] mx-3 p-5 rounded-xl border border-slate/15 bg-paper">
      <p className="text-sm text-slate leading-relaxed mb-3">&ldquo;{quote}&rdquo;</p>
      <p className="text-xs text-slate/70">
        <span className="font-medium text-slate">{name}</span>
        <span className="mx-1.5">·</span>
        <span>{brand}</span>
      </p>
    </div>
  );
}

export default function TestimonialMarquee() {
  const loop = [...TESTIMONIALS, ...TESTIMONIALS];

  return (
    <section className="py-12 overflow-hidden">
      <div className="relative">
        <div className="absolute left-0 top-0 bottom-0 w-16 bg-gradient-to-r from-paper to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-16 bg-gradient-to-l from-paper to-transparent z-10 pointer-events-none" />

        <div className="flex w-max animate-marquee">
          {loop.map((t, i) => (
            <TestimonialCard key={i} quote={t.quote} name={t.name} brand={t.brand} />
          ))}
        </div>
      </div>

      <style jsx>{`
        @keyframes marquee {
          from {
            transform: translateX(0);
          }
          to {
            transform: translateX(-50%);
          }
        }
        :global(.animate-marquee) {
          animation: marquee 100s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          :global(.animate-marquee) {
            animation: none;
          }
        }
      `}</style>
    </section>
  );
}
