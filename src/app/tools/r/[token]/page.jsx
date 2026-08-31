import { getRunByToken } from "@/lib/tools/freeToolStore";
import { looksLikeVerifyToken } from "@/lib/tools/verifyToken";
import { checkpointsFor } from "@/lib/tools/checkpoints";
import RunReport from "@/components/features/tools/RunReport";

/**
 * Where the verification link lands. Confirming the address and starting the
 * analysis are the same event, so this page runs it and then renders it.
 *
 * ⚠️ noindex, AND IT MATTERS. This URL contains a live credential and a report
 * about somebody's business. It is also linked from an email, which is exactly
 * the kind of URL that ends up in a crawler's hands via a toolbar or a forwarded
 * message. A search result pointing at a stranger's report would be a leak we
 * published ourselves.
 */
export const metadata = {
  title: "Your report | Blot",
  robots: { index: false, follow: false },
};

export default async function ToolReportPage({ params }) {
  const { token } = await params;

  /**
   * ⚠️ ONE READ HERE SO THE CHECKLIST PAINTS ON FRAME ONE. The steps depend on
   * the tool, and on whether a campaign run has a CSV to parse — neither of which
   * the browser knows. Waiting for the stream's first event to find out would
   * open the page on an empty box for the length of a round trip, which is the
   * one moment the visitor is deciding whether this thing is working.
   *
   * ⚠️ ONLY THE SHAPE CROSSES, NEVER THE RESULT. Rendering a stored report from
   * here would duplicate the run route's replay logic in a second place, and the
   * two would drift. This answers "what is about to happen", nothing else.
   */
  const run = looksLikeVerifyToken(token) ? await getRunByToken(token) : null;
  const checkpoints = run ? checkpointsFor(run.tool, { hasCsv: run.input?.source === "csv" }) : [];

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-20">
      <RunReport token={token} checkpoints={checkpoints} />
    </div>
  );
}
