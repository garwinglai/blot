import Image from "next/image";
import { FOUNDER } from "@/content/landing-v2";

export default function FounderSection() {
  return (
    <section className="py-20 px-6">
      <div className="max-w-4xl mx-auto">
        <h2 className="text-xs text-slate text-center mb-10 uppercase tracking-[0.2em]">
          Why I built Blot
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-8 md:gap-10 items-start">
          <div className="flex flex-col items-center md:items-start">
            <div className="relative w-32 h-32 md:w-44 md:h-44 rounded-2xl overflow-hidden border border-slate/15">
              <Image
                src={FOUNDER.photo}
                alt={`${FOUNDER.name}, ${FOUNDER.title}`}
                fill
                className="object-cover"
              />
            </div>
            <p className="mt-3 text-sm font-medium text-ink">{FOUNDER.name}</p>
            <p className="text-xs text-slate">{FOUNDER.title}</p>
          </div>

          <div className="space-y-4 text-base text-slate leading-relaxed">
            {FOUNDER.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            <p className="text-ink font-medium pt-2">{FOUNDER.closer}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
