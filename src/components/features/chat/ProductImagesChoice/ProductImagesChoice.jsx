"use client";

const OPTIONS = [
  {
    id: "no_images",
    title: "No product images",
    description: "I'll add them later or don't have any",
    sendValue: "I have no product images",
  },
];

export default function ProductImagesChoice({ onSelect, disabled }) {
  const handleClick = (opt) => {
    if (!disabled && onSelect) onSelect(opt.sendValue);
  };

  return (
    <div
      className="mt-4 flex flex-col rounded-lg border border-slate/10 overflow-hidden"
      role="group"
      aria-label="Product images"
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
