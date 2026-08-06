import StepMarker from "./StepMarker";
import StepTitle from "./StepTitle";
import PromptChip from "./PromptChip";

// One step row: the ask on the left, what Blot returns on the right. Every row
// runs the same direction on purpose. Alternating sides looks livelier in a
// mockup but makes the eye hunt for where the text restarts, and the left edge
// is where a scanning reader already is.
//
// items-start, not items-center: centering floats each copy block 90-115px
// off its own visual, which leaves more space inside a step than between two
// of them and stops the row reading as one group.
export default function HowItWorksStep({ step, visual }) {
  return (
    <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2 md:gap-14">
      <div>
        <StepMarker eyebrow={step.eyebrow} />
        <StepTitle step={step} />
        <p className="mt-3 text-base leading-relaxed text-ink/75">{step.caption}</p>
        <PromptChip text={step.prompt} images={step.promptImages} />
      </div>

      <div>{visual}</div>
    </div>
  );
}
