"use client";

import Link from "next/link";

const STATUS_DOT = {
  overdue: "bg-red-500",
  "due-soon": "bg-amber-500",
  current: "bg-emerald-500",
};

// Same one-sentence phrasing as the detail page's pill, so the label and the
// number never say the same word twice.
const STATUS_TEXT = {
  overdue: (d) => `Overdue by ${Math.abs(d)} days`,
  "due-soon": (d) => `Due in ${d} days`,
  current: (d) => `Up to date for ${d} more days`,
};

export default function PlaybookCard({ playbook }) {
  const { slug, name, meta, status, daysUntilReview } = playbook;
  const sourceCount = meta.sources?.length || 0;
  const verifyCount = meta.valuesToVerify?.length || 0;
  const daysText = (STATUS_TEXT[status] || STATUS_TEXT.current)(daysUntilReview);

  return (
    <Link
      href={`/admin/playbooks/${slug}`}
      className="block bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm px-5 py-4 hover:border-slate/40 transition-colors"
    >
      <div className="flex items-center gap-2 mb-2">
        <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[status]}`} />
        <h3 className="text-sm font-medium text-ink truncate">{name}</h3>
      </div>
      {meta.summary && (
        <p className="text-xs text-ink/80 leading-relaxed mb-2 line-clamp-2">{meta.summary}</p>
      )}
      <p className="text-xs text-slate mb-1">{daysText}</p>
      <div className="flex gap-3 text-xs text-slate/70">
        <span>Last: {meta.lastReviewed}</span>
        <span>{sourceCount} source{sourceCount !== 1 ? "s" : ""}</span>
        <span>{verifyCount} to verify</span>
      </div>
    </Link>
  );
}
