// URL pill → arrow → tile grid (compact)
export default function StrategyVisual() {
  return (
    <div className="mt-5 flex justify-center overflow-visible">
      <div className="relative flex flex-col items-center gap-2.5">
        <div className="w-32 h-5 border border-slate/20 rounded-full group-hover:border-ink/30 transition-colors" />

        <svg
          className="w-5 h-6 text-slate/30 group-hover:text-ink/40 transition-colors"
          viewBox="0 0 24 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M12 2 C12 12, 12 20, 12 26" />
          <path d="M7 22 L12 28 L17 22" />
        </svg>

        <div className="grid grid-cols-2 gap-2">
          <div className="w-16 h-7 border border-slate/20 rounded-md group-hover:border-ink/30 transition-colors" />
          <div className="w-16 h-7 border border-slate/20 rounded-md group-hover:border-ink/30 transition-colors" />
          <div className="w-16 h-7 border border-slate/20 rounded-md group-hover:border-ink/30 transition-colors" />
          <div className="w-16 h-7 border border-slate/20 rounded-md group-hover:border-ink/30 transition-colors" />
        </div>
      </div>
    </div>
  );
}
