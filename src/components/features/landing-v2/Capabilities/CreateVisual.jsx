// Source product tile → two generated ad frames.
export default function CreateVisual() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-14 h-14 rounded-lg border border-slate/20 bg-slate/10 group-hover:border-ink/30 group-hover:bg-coal/15 transition-colors shrink-0" />

      <svg
        className="w-4 h-4 text-slate/30 group-hover:text-ink/40 transition-colors shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 12 L19 12" />
        <path d="M13 6 L19 12 L13 18" />
      </svg>

      <div className="flex gap-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="w-14 h-[72px] rounded-lg border border-slate/20 overflow-hidden group-hover:border-ink/30 transition-colors"
          >
            <div className="h-9 bg-slate/10 group-hover:bg-coal/15 transition-colors" />
            <div className="p-1.5 space-y-1">
              <div className="h-1 w-3/4 rounded-full bg-slate/20" />
              <div className="h-1 w-1/2 rounded-full bg-slate/20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
