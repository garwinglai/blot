"use client";

const OPTIONS = [
  {
    id: "fresh",
    title: "Fresh",
    description: "Never run ads or want to start from scratch",
    sendValue: "Fresh",
  },
  {
    id: "lookalike",
    title: "Lookalike",
    description: "I have existing audience data to target",
    sendValue: "Lookalike",
    comingSoon: true,
  },
];

export default function AudienceTypeChoice({ onSelect, disabled }) {
  const handleClick = (opt) => {
    if (opt.comingSoon || disabled || !onSelect) return;
    onSelect(opt.sendValue);
  };

  return (
    <div
      className="mt-4 flex flex-col rounded-lg border border-slate/10 overflow-hidden"
      role="group"
      aria-label="Choose audience type"
    >
      {OPTIONS.map((opt, i) => {
        const isDisabled = opt.comingSoon || disabled;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleClick(opt)}
            disabled={isDisabled}
            className={`
              group w-full flex items-start gap-3 px-4 py-3.5 text-left
              transition-colors duration-150
              ${i > 0 ? "border-t border-slate/10" : ""}
              ${isDisabled
                ? "cursor-not-allowed opacity-70"
                : "hover:bg-slate/5 active:bg-slate/10"}
            `}
          >
            <span
              className={`
                mt-0.5 shrink-0 w-4 h-4 rounded-full border transition-colors
                ${isDisabled ? "border-slate/30" : "border-slate/40 group-hover:border-slate/60"}
              `}
              aria-hidden
            />
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <span
                className={`text-[15px] font-medium leading-snug ${
                  isDisabled ? "text-slate" : "text-ink"
                }`}
              >
                {opt.title}
              </span>
              <span
                className={`text-[13px] leading-snug ${
                  isDisabled ? "text-slate/60" : "text-slate"
                }`}
              >
                {opt.description}
              </span>
            </div>
            {opt.comingSoon && (
              <span className="text-[11px] text-slate/50 uppercase tracking-wide shrink-0">
                Coming soon
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
