// Campaign plan outline: header + checked line items the user signs off on.
function Check() {
  return (
    <span className="flex items-center justify-center w-3.5 h-3.5 rounded-full bg-grape/15 shrink-0">
      <svg
        className="w-2 h-2 text-grape"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2.5 6.5 L5 9 L9.5 3.5" />
      </svg>
    </span>
  );
}

export default function PlanVisual() {
  return (
    <div className="w-44 border border-slate/20 rounded-lg p-3 space-y-2.5">
      <div className="h-2 w-20 rounded-full bg-slate/25" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-2">
          <Check />
          <div className="h-1.5 flex-1 rounded-full bg-slate/15" />
        </div>
      ))}
    </div>
  );
}
