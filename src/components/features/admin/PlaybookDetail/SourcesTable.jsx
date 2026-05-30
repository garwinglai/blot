"use client";

export default function SourcesTable({ sources }) {
  if (!sources || sources.length === 0) {
    return <p className="text-sm text-slate">No sources listed.</p>;
  }

  return (
    <div className="border border-slate/20 rounded-xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-coal/3">
            <th className="text-left px-4 py-2 text-xs font-medium text-slate">Source</th>
            <th className="text-left px-4 py-2 text-xs font-medium text-slate">URL</th>
            <th className="text-left px-4 py-2 text-xs font-medium text-slate">Accessed</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source, i) => (
            <tr key={i} className="border-t border-slate/10">
              <td className="px-4 py-2.5 text-ink">{source.name}</td>
              <td className="px-4 py-2.5">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-plum hover:underline truncate block max-w-xs"
                >
                  {source.url?.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}
                </a>
              </td>
              <td className="px-4 py-2.5 text-slate">{source.accessed || source.year || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
