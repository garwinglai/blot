import { HOW_IT_WORKS_V2 } from "@/content/landing-v2";
import HowItWorksStep from "./HowItWorksStep";
import BrandChatCard from "./BrandChatCard";
import ResearchShowcase from "./ResearchShowcase";
import CreateChatCard from "./CreateChatCard";
import CreativeCarousel from "./CreativeCarousel";
import PlanBriefShowcase from "./PlanBriefShowcase";
import AnalyzeShowcase from "./AnalyzeShowcase";
import StepProgress from "./StepProgress";

// Pick the right visual for a step. Wrapped so the map can stay a thin loop
// that just supplies the scroll anchor each step needs for the progress rail.
function renderStep(step, i) {
  if (step.id === "brand")
    return <UnifiedStep step={step} card={<BrandChatCard />} flipped={false} />;
  if (step.id === "research") return <ResearchShowcase step={step} />;
  if (step.id === "create") return <CreateStep step={step} />;
  if (step.id === "plan")
    return <HowItWorksStep step={step} index={i} visual={<PlanBriefShowcase />} />;
  if (step.id === "analyze")
    return <HowItWorksStep step={step} index={i} visual={<AnalyzeShowcase />} />;
  return <HowItWorksStep step={step} index={i} />;
}

// Steps 1 (URL → brand) and 2 (research) are unified: copy on one side, a single
// chat card that holds the prompt AND the result on the other. No separate
// prompt chip — the chat lives in the card. `flipped` alternates the sides.
function UnifiedStep({ step, card, flipped }) {
  return (
    <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-14">
      <div className={flipped ? "md:order-2" : ""}>
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-slate">
          {step.eyebrow}
        </p>
        <h3 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">
          {step.title}
        </h3>
        <p className="mt-3 text-base leading-relaxed text-ink/75">{step.caption}</p>
      </div>
      <div className={flipped ? "md:order-1" : ""}>{card}</div>
    </div>
  );
}

// Step 3: copy + the user's chat (with attached references) on the left, the
// auto-rotating carousel of generated ads on the right.
function CreateStep({ step }) {
  return (
    <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-14">
      <div className="md:order-1">
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-slate">
          {step.eyebrow}
        </p>
        <h3 className="text-2xl md:text-3xl font-bold tracking-tight text-ink">
          {step.title}
        </h3>
        <p className="mt-3 text-base leading-relaxed text-ink/75">{step.caption}</p>
        {step.exchange && (
          <div className="mt-6">
            <CreateChatCard exchange={step.exchange} />
          </div>
        )}
      </div>
      <div className="md:order-2">
        <CreativeCarousel slides={step.generated} />
      </div>
    </div>
  );
}

export default function HowItWorksV2() {
  return (
    <section
      data-hiw-section
      className="relative z-20 bg-paper px-6 py-20 md:py-28"
    >
      <StepProgress ids={HOW_IT_WORKS_V2.map((s) => s.id)} />
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 text-center md:mb-20">
          <p className="mb-3 text-xs md:text-sm font-medium uppercase tracking-[0.2em] text-slate">
            What you get
          </p>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-ink">
            An entire marketing team, One AI chat.
          </h2>
        </div>

        <div className="space-y-20 md:space-y-28">
          {HOW_IT_WORKS_V2.map((step, i) => (
            <div key={step.id} data-hiw-step={i} className="scroll-mt-24">
              {renderStep(step, i)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
