// 2×2 grid of competitor-ad results: image area over two text lines.
export default function ResearchVisual() {
  return (
    <div className="grid grid-cols-2 gap-2.5 w-[200px]">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="border border-slate/20 rounded-lg overflow-hidden group-hover:border-ink/30 transition-colors"
        >
          <div className="h-12 bg-slate/10 group-hover:bg-coal/15 transition-colors" />
          <div className="p-2 space-y-1.5">
            <div className="h-1.5 w-3/4 rounded-full bg-slate/20" />
            <div className="h-1.5 w-1/2 rounded-full bg-slate/20" />
          </div>
        </div>
      ))}
    </div>
  );
}
