const SOURCES = [
  { key: "website", label: "Analyzing website brand..." },
  { key: "shopify", label: "Importing Shopify data..." },
  { key: "canva", label: "Syncing Canva brand kit..." },
  { key: "logos", label: "Detecting logos..." },
];

export default function CollectionProgress({ sourceStatus }) {
  const visible = SOURCES.filter(({ key }) => sourceStatus[key] !== "skipped");

  return (
    <div className="py-8 space-y-3 max-w-xs mx-auto">
      {visible.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-slate">
          <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span>Finishing brand analysis...</span>
        </div>
      ) : (
        visible.map(({ key, label }) => {
          const isDone = sourceStatus[key] === "done";
          return (
            <div key={key} className="flex items-center gap-2 text-sm">
              {isDone ? (
                <svg className="w-4 h-4 text-emerald-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              ) : (
                <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
              )}
              <span className={isDone ? "text-ink" : "text-slate"}>{label}</span>
            </div>
          );
        })
      )}
      <p className="text-xs text-slate/50 mt-4 text-center">Larger websites may take a bit longer.</p>
    </div>
  );
}
