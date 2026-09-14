import { getRunByToken } from "@/lib/tools/freeToolStore";
import { looksLikeVerifyToken } from "@/lib/tools/verifyToken";
import { checkpointsFor } from "@/lib/tools/checkpoints";
import RunReport from "@/components/features/tools/RunReport";

/**
 * Where the verification link lands. Confirming the address and starting the
 * analysis are the same event, so this page runs it and then renders it.
 *
 * ⚠️ Keep noindex. The URL carries a live credential and a report about
 * someone's business, and emailed links reach crawlers.
 */
export const metadata = {
  title: "Your report | Blot",
  robots: { index: false, follow: false },
};

export default async function ToolReportPage({ params }) {
  const { token } = await params;

  /**
   * One server read so the checklist paints on the first frame. The steps depend
   * on the tool and on whether a campaign run has a CSV, which the browser does
   * not know yet.
   *
   * Only the checklist shape is passed down, never the stored result. Replaying
   * a report belongs to the run route alone.
   */
  const run = looksLikeVerifyToken(token) ? await getRunByToken(token) : null;
  const checkpoints = run ? checkpointsFor(run.tool, { hasCsv: run.input?.source === "csv" }) : [];

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-20">
      <RunReport token={token} checkpoints={checkpoints} />
    </div>
  );
}
