"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { ANALYSIS_TASK } from "@/lib/tutorial/tutorialScript";

/** A read older than this with no result is over, whatever happened to it. */
const RUN_GIVE_UP_MS = 10 * 60 * 1000;

/**
 * Pick a campaign and the analysis runs, the same read the Report tab's Analyze
 * button does (POST /api/campaigns/[metaId]/report).
 *
 * ⚠️ NOT THROUGH CHAT. Asked in chat, Blot answers "tap it, then hit Analyze on
 * its panel", so the tutorial runs the read itself and the result lands where
 * the report lives. The pick is stored first (recordAnalysisPick) so a reload
 * shows "Reading" instead of offering, and charging for, a second read.
 */
export default function AnalysisCampaignPicker({ campaigns }) {
  const { progress, recordAnalysisPick, refresh, skipTask } = useTutorial();
  const [failed, setFailed] = useState(false);
  const pick = progress?.analysis_campaign;
  const runAt = Date.parse(progress?.done?.analysis_run || "");
  const running = !failed && pick && !Number.isNaN(runAt) && Date.now() - runAt < RUN_GIVE_UP_MS;

  const run = async (c) => {
    setFailed(false);
    recordAnalysisPick({ id: c.id, metaId: c.metaId, name: c.name, live: c.live });
    try {
      const res = await fetch(`/api/campaigns/${c.metaId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      // A stream of NDJSON events: read it to the end, and the last one says how
      // it went. A `done` with ok:false is a read that ran and could not finish.
      const text = res.ok ? await res.text() : "";
      const events = text.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } });
      const last = events.filter(Boolean).at(-1);
      // `done` with ok:false carries a reason written for the owner (no delivery
      // yet, for one), which says more than a generic failure.
      if (!res.ok || last?.type === "error" || (last?.type === "done" && !last.ok)) {
        setFailed(last?.type === "done" && last.error ? last.error : true);
      }
    } catch {
      setFailed(true);
    } finally {
      refresh();
    }
  };

  if (running) return <p className="text-[14px] text-slate">{ANALYSIS_TASK.running(pick.name)}</p>;

  return (
    <div>
      <p className="text-[14px] text-ink">
        {typeof failed === "string" ? failed : failed ? ANALYSIS_TASK.failed : ANALYSIS_TASK.pick}
      </p>
      <div className="mt-2 flex flex-col gap-1.5">
        {campaigns.map((c) => (
          <Button key={c.id} size="sm" variant="outline" className="justify-start" onClick={() => run(c)}>
            <span className="truncate">{c.name}</span>
            {!c.live && <span className="text-[11px] text-slate">{c.ended ? ANALYSIS_TASK.ended : ANALYSIS_TASK.paused}</span>}
          </Button>
        ))}
      </div>
      {failed && (
        <button type="button" onClick={() => skipTask("analysis")} className="mt-2 text-[12px] text-slate underline underline-offset-2 hover:text-ink">
          {ANALYSIS_TASK.skip}
        </button>
      )}
    </div>
  );
}
