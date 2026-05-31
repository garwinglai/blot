// URL pill → brand kit: logo tile + brand color swatches.
export default function BrandKitVisual() {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="w-24 h-4 border border-slate/20 rounded-full" />

      <svg
        className="w-3.5 h-4 text-slate/30"
        viewBox="0 0 24 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <path d="M12 2 C12 12, 12 20, 12 26" />
        <path d="M7 22 L12 28 L17 22" />
      </svg>

      <div className="flex items-center gap-2.5 border border-slate/20 rounded-lg p-2.5">
        <div className="w-7 h-7 rounded-md bg-slate/15" />
        <div className="flex gap-1.5">
          <span className="w-3 h-3 rounded-full bg-plum/70" />
          <span className="w-3 h-3 rounded-full bg-apricot/70" />
          <span className="w-3 h-3 rounded-full bg-grape/70" />
        </div>
      </div>
    </div>
  );
}
