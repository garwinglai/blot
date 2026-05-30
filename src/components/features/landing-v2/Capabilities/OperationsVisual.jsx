// Stack of action cards: scale / kill / duplicate, each a labeled-pill stand-in
export default function OperationsVisual() {
  const actions = [
    { width: "w-24" },
    { width: "w-32" },
    { width: "w-28" },
  ];

  return (
    <div className="mt-8 flex justify-center">
      <div className="flex flex-col items-center gap-3">
        {actions.map((a, i) => (
          <div
            key={i}
            className="flex items-center gap-3 px-3 py-2.5 border border-slate/20 group-hover:border-ink/30 transition-colors rounded-lg"
          >
            <div className="w-2 h-2 rounded-full bg-slate/40 group-hover:bg-coal/50 transition-colors" />
            <div
              className={`h-1.5 ${a.width} bg-slate/20 group-hover:bg-coal/30 transition-colors rounded-full`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
