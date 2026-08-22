"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";

/**
 * Label/value pairs for the detail modal. Rows whose value is null are dropped
 * rather than rendered as an em dash, so a section shows what is known instead
 * of a column of blanks.
 *
 * A row carrying `href` becomes a link that opens in a new tab — the point of
 * clicking a user's site is to look at it beside their record, not instead of it.
 */
export default function DetailGrid({ rows }) {
  const visible = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== "");
  if (visible.length === 0) return <p className="text-sm text-slate">Nothing recorded.</p>;

  return (
    <dl className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-4 gap-y-1.5 text-sm">
      {visible.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-slate">{r.label}</dt>
          <dd className={`text-ink break-words ${r.mono ? "font-mono text-xs" : ""}`}>
            {r.href ? (
              <a
                href={r.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-plum hover:underline"
              >
                {r.value}
                <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5 shrink-0" />
              </a>
            ) : (
              r.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
