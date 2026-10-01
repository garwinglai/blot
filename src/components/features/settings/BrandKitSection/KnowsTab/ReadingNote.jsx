"use client";

import { Button } from "@/components/ui";

/**
 * Where the read of their site stands. It runs right after signup, while the welcome tutorial
 * walks them here, so the empty state has to say it is still working.
 */
export default function ReadingNote({ status, hasSite, count, onRetry }) {
  if (status === "reading") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-md border border-silver/30 px-3 py-2.5 text-sm text-slate">
        <span className="w-3 h-3 border border-slate/40 border-t-transparent rounded-full animate-spin shrink-0" />
        Blot is still reading your site. This fills in by itself in about a minute.
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-apricot/40 px-3 py-2.5 text-sm text-ink">
        Blot could not finish reading your site.
        <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  if (!count) {
    return <p className="text-sm text-slate">{hasSite ? "Nothing found on your site yet. Add what Blot should know in each section below." : "Share your website above, or add what Blot should know below."}</p>;
  }
  return null;
}
