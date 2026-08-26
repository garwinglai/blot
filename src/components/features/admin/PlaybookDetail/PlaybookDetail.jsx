"use client";

import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import ReviewStatus from "./ReviewStatus";
import SourcesTable from "./SourcesTable";
import ValuesToVerify from "./ValuesToVerify";

export default function PlaybookDetail({ playbook }) {
  const { name, file, meta, status, daysUntilReview } = playbook;

  return (
    <div className="max-w-3xl">
      <Link
        href="/admin/playbooks"
        className="inline-flex items-center gap-1.5 text-sm text-slate hover:text-ink transition-colors mb-4"
      >
        <ArrowLeftIcon className="w-3.5 h-3.5" />
        Back to Playbooks
      </Link>

      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-lg font-medium text-ink mb-1">{name}</h1>
          <p className="text-xs font-mono text-slate">playbooks/{file}</p>
        </div>
        <ReviewStatus status={status} daysUntilReview={daysUntilReview} />
      </div>

      {/* What this playbook is, in plain language. Sits above the review dates
          because "what am I looking at" comes before "is it stale". */}
      {(meta.summary || meta.usedFor) && (
        <div className="bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm px-5 py-4 mb-6 space-y-4">
          {meta.summary && (
            <div>
              <p className="text-xs text-slate mb-1">What this is</p>
              <p className="text-sm text-ink leading-relaxed">{meta.summary}</p>
            </div>
          )}
          {meta.usedFor && (
            <div>
              <p className="text-xs text-slate mb-1">Where Blot uses it</p>
              <p className="text-sm text-ink leading-relaxed">{meta.usedFor}</p>
            </div>
          )}
        </div>
      )}

      {/* Review dates */}
      <div className="bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm px-5 py-4 mb-6">
        <div className="flex gap-8">
          <div>
            <p className="text-xs text-slate mb-0.5">Last Reviewed</p>
            <p className="text-sm text-ink font-medium">{meta.lastReviewed}</p>
          </div>
          <div>
            <p className="text-xs text-slate mb-0.5">Next Review Due</p>
            <p className="text-sm text-ink font-medium">{meta.nextReviewDue}</p>
          </div>
        </div>
      </div>

      {/* Sources */}
      <div className="mb-6">
        <h2 className="text-sm font-medium text-ink mb-3">Sources ({meta.sources?.length || 0})</h2>
        <SourcesTable sources={meta.sources} />
      </div>

      {/* Values to Verify */}
      <div>
        <h2 className="text-sm font-medium text-ink mb-3">Values to Verify ({meta.valuesToVerify?.length || 0})</h2>
        <ValuesToVerify values={meta.valuesToVerify} />
      </div>
    </div>
  );
}
