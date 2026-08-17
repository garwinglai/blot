import { HOW_IT_WORKS_V2 } from "@/content/landing-v2";
import HowItWorksStep from "./HowItWorksStep";
import BrandChatCard from "./BrandChatCard";
import CreativeCarousel from "./CreativeCarousel";
import PlanBriefShowcase from "./PlanBriefShowcase";
import AnalyzeShowcase from "./AnalyzeShowcase";
import StepProgress from "./StepProgress";

// Which product surface each step shows. Every row is otherwise identical, so
// the only thing a step needs to declare is what lands in the right column.
const VISUALS = {
  plan: () => <PlanBriefShowcase />,
  brand: () => <BrandChatCard />,
  create: (step) => <CreativeCarousel slides={step.generated} />,
  analyze: () => <AnalyzeShowcase />,
};

export default function HowItWorksV2() {
  return (
    <section
      data-hiw-section
      className="relative z-20 bg-paper px-6 py-16 md:py-28"
    >
      <StepProgress ids={HOW_IT_WORKS_V2.map((s) => s.id)} />
      <div className="mx-auto max-w-5xl">
        <div className="mb-16 text-center md:mb-20">
          {/* One row, with a rule between the two halves rather than a line
              break. "4 Steps" sets an expectation — how much of this section
              there is before a reader commits to it — and the divider keeps it
              legible as its own fact without spending a second line on it.

              The pipe is lighter than the words it separates. At full weight a
              divider competes with both halves for the same glance.

              ⚠️ It stays SMALLER than the h2 below it and stays slate, not ink.
              It is a signpost for the section, not a second headline — sized past
              the h2 it would be the first thing read and the actual claim would
              be the second. */}
          <p className="mb-4 text-sm md:text-base font-semibold uppercase tracking-[0.2em] text-slate">
            How it works
            <span className="mx-2 font-normal text-slate/40">|</span>
            4 Steps
          </p>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-ink">
            Blot does the work, you decide.
          </h2>
        </div>

        {/* Mobile rhythm, on an 8px scale: 32px inside a step (the grid gap),
            64px between steps, 128px between sections. Each level is double the
            one below it, so the grouping is unambiguous without any borders. */}
        <div className="space-y-16 md:space-y-28">
          {HOW_IT_WORKS_V2.map((step, i) => (
            <div key={step.id} data-hiw-step={i} className="scroll-mt-24">
              <HowItWorksStep step={step} visual={VISUALS[step.id]?.(step)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
