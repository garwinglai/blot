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
  },
];

export default function AudienceTypeChoice({ onSelect, disabled }) {
  const handleClick = (opt) => {
    if (!disabled && onSelect) onSelect(opt.sendValue);
  };

  return (
    <div
      className="mt-4 flex flex-col rounded-lg border border-slate/10 overflow-hidden"
      role="group"
      aria-label="Choose audience type"
    >
      {OPTIONS.map((opt, i) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => handleClick(opt)}
          disabled={disabled}
          className={`
            group w-full flex items-start gap-3 px-4 py-3.5 text-left
            transition-colors duration-150
            ${i > 0 ? "border-t border-slate/10" : ""}
            ${disabled
              ? "cursor-not-allowed opacity-50"
              : "hover:bg-slate/5 active:bg-slate/10"}
          `}
        >
          <span
            className={`
              mt-0.5 shrink-0 w-4 h-4 rounded-full border transition-colors
              ${disabled ? "border-slate/30" : "border-slate/40 group-hover:border-slate/60"}
            `}
            aria-hidden
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <span
              className={`text-[15px] font-medium leading-snug ${
                disabled ? "text-slate" : "text-ink"
              }`}
            >
              {opt.title}
            </span>
            <span
              className={`text-[13px] leading-snug ${
                disabled ? "text-slate/60" : "text-slate"
              }`}
            >
              {opt.description}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
