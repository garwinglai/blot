// The repeating landmark down the left edge of the ladder. A scanning eye needs
// something to catch on every 400px, and the step number is the only thing on
// the row that says "you are here", so it carries the accent instead of being
// the quietest text in the block. The rule gives every step the same left edge.
export default function StepMarker({ eyebrow }) {
  const digits = String(eyebrow).match(/\d+/)?.[0];

  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="text-[15px] font-semibold leading-none tabular-nums text-plum">
        {digits ? digits.padStart(2, "0") : eyebrow}
      </span>
      <span className="h-px w-10 bg-slate/20" />
    </div>
  );
}
