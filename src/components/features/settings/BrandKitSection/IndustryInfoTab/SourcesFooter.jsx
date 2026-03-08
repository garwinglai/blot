"use client";

function formatRelativeDate(dateStr) {
  if (!dateStr) return "Never";
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 60) return "1 month ago";
  return `${Math.floor(days / 30)} months ago`;
}

export default function SourcesFooter({ sources, fetchedAt }) {
  return (
    <div className="mt-6 pt-4 border-t border-slate/10">
      <div className="flex items-center justify-between text-xs text-slate/70">
        <div className="flex gap-3">
          <span>Industry data from:</span>
          {sources?.map((s, i) => (
            <span key={i}>
              {s.name} ({s.year})
            </span>
          ))}
        </div>
        <span>Updated {formatRelativeDate(fetchedAt)}</span>
      </div>
    </div>
  );
}
