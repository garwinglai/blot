import { CAPABILITIES_V2 } from "@/content/landing-v2";
import ChatPrompt from "./ChatPrompt";
import ResearchVisual from "./ResearchVisual";
import CreateVisual from "./CreateVisual";
import RunVisual from "./RunVisual";

const VISUALS = {
  research: ResearchVisual,
  create: CreateVisual,
  run: RunVisual,
};

function Card({ id, headline, subline, prompt }) {
  const Visual = VISUALS[id];

  return (
    <div className="group bg-paper border border-slate/20 rounded-xl p-7 flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <h3 className="text-xl font-semibold text-ink">{headline}</h3>
      <p className="text-sm text-slate leading-relaxed mt-1.5 mb-5">{subline}</p>

      <ChatPrompt>{prompt}</ChatPrompt>

      <svg
        className="w-4 h-5 mx-auto my-4 text-slate/30 group-hover:text-ink/40 transition-colors"
        viewBox="0 0 24 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <path d="M12 2 C12 12, 12 20, 12 26" />
        <path d="M7 22 L12 28 L17 22" />
      </svg>

      <div className="flex-1 flex items-start justify-center">
        <Visual />
      </div>
    </div>
  );
}

export default function CapabilitiesV2() {
  return (
    <section id="capabilities" className="relative z-20 pt-2 pb-20 px-6">
      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5">
        {CAPABILITIES_V2.map((c) => (
          <Card key={c.id} {...c} />
        ))}
      </div>
    </section>
  );
}
