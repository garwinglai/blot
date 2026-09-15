"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";

/**
 * One row per thing needed, with the link to go set it up on the right. No
 * numbers: none of these is a sequence. `description` is optional and sits under
 * the title when a caller has one.
 */
export default function RequirementsList({ requirements }) {
  if (!requirements?.length) return null;

  return (
    <ul className="rounded-lg border border-silver/50 divide-y divide-silver/40">
      {requirements.map((req) => (
        <li key={req.title} className="flex items-start justify-between gap-4 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-[13px] text-ink">{req.title}</p>
            {req.description && (
              <p className="text-[12px] text-slate leading-relaxed mt-0.5">{req.description}</p>
            )}
          </div>
          {req.link && (
            <a
              href={req.link}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 text-[12px] text-plum hover:underline leading-5"
            >
              {req.linkText}
              <ArrowTopRightOnSquareIcon className="w-3 h-3" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
