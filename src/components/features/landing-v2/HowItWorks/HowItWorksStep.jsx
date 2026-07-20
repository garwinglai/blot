import AssetSlot from "./AssetSlot";
import MiniChat from "./MiniChat";

// Chat line that triggers the step, styled as a mini chat bubble.
function PromptChip({ text }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-slate/20 bg-paper px-3.5 py-1.5 shadow-sm">
      <span className="text-slate/50">@</span>
      <span className="text-[13px] text-ink">{text}</span>
    </div>
  );
}

// One step row: copy on one side, a visual on the other. Pass `visual` to
// override the default screenshot slot (e.g. the live brand-kit showcase).
// Alternates sides by index for rhythm.
export default function HowItWorksStep({ step, index, visual, flipped: flippedProp }) {
  const flipped = flippedProp ?? index % 2 === 1;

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

        {step.exchange ? (
          <div className="mt-6">
            <MiniChat exchange={step.exchange} />
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <PromptChip text={step.prompt} />
            {step.badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-grape/10 px-3 py-1 text-xs font-medium text-grape">
                {step.badge.text}
              </span>
            )}
          </div>
        )}
      </div>

      <div className={flipped ? "md:order-1" : ""}>
        {visual || <AssetSlot src={step.asset} alt={step.title} label={step.assetLabel} />}
      </div>
    </div>
  );
}
