import { PROBLEM_RESULT } from "@/content/landing-v2";
import ProblemRow from "./ProblemRow";
import RecommendationVisual from "./visuals/RecommendationVisual";
import ApprovalVisual from "./visuals/ApprovalVisual";
import PlanVisual from "./visuals/PlanVisual";
import CreativeVisual from "./visuals/CreativeVisual";

const VISUALS = {
  recommendation: RecommendationVisual,
  approval: ApprovalVisual,
  plan: PlanVisual,
  creative: CreativeVisual,
};

export default function ProblemResultV2() {
  return (
    <section className="relative z-20 bg-paper px-6 py-20 md:py-28 border-t border-slate/10">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-16 md:mb-20">
          <p className="text-xs md:text-sm font-medium uppercase tracking-[0.2em] text-slate mb-3">
            What you&apos;ll get
          </p>
          <h2 className="text-3xl md:text-4xl font-bold text-ink tracking-tight">
            Your problem, solved on screen.
          </h2>
        </div>

        <div className="space-y-20 md:space-y-28">
          {PROBLEM_RESULT.map((c, i) => {
            const Visual = VISUALS[c.visual];
            return (
              <ProblemRow key={c.id} index={i} problem={c.problem} result={c.result}>
                <Visual />
              </ProblemRow>
            );
          })}
        </div>
      </div>
    </section>
  );
}
