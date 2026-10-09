"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { AUTO_AGENT } from "@/lib/tutorial/tutorialScript";
import { DEFAULT_AGENT_CADENCE, DEFAULT_AGENT_HOUR, DEFAULT_AGENT_MINUTE, DEFAULT_AGENT_NAME } from "@/lib/scheduler/agentDefaults";

/**
 * After an analysis: open the report, and turn on the morning check for the
 * campaign just read.
 *
 * ⚠️ TURNING IT ON IS THE OWNER'S CLICK, through the same route Settings uses
 * (POST /api/schedules), so it is approved, never assumed. A paused campaign
 * gets a paused agent that starts when the campaign runs again; that is the
 * route's rule, not this card's, so this only reports which one it got.
 */
export default function AutoAgentOffer() {
  const { progress, refresh } = useTutorial();
  const { openPanel } = useWorkspace();
  const [state, setState] = useState(null); // null | busy | on | waiting | already | failed
  const campaign = progress?.analysis_campaign;
  if (!campaign?.id) return null;

  const turnOn = async () => {
    setState("busy");
    try {
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: DEFAULT_AGENT_NAME,
          campaign_entity_id: campaign.id,
          cadence: DEFAULT_AGENT_CADENCE,
          hour: DEFAULT_AGENT_HOUR,
          minute: DEFAULT_AGENT_MINUTE,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409) setState("already");
      else if (!res.ok) setState("failed");
      else setState(body?.schedule?.is_active ? "on" : "waiting");
    } catch {
      setState("failed");
    } finally {
      refresh();
    }
  };

  const done = ["on", "waiting", "already"].includes(state);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => openPanel("campaigns", { campaignId: campaign.id, tab: "report" })}>
        {AUTO_AGENT.openReport}
      </Button>
      {done ? (
        <span className="flex items-center gap-1.5 text-[13px] text-slate">
          <CheckCircleIcon className="h-4 w-4 text-plum" aria-hidden="true" />
          {AUTO_AGENT[state]}
        </span>
      ) : (
        <Button size="sm" onClick={turnOn} disabled={state === "busy"}>{AUTO_AGENT.turnOn}</Button>
      )}
      {state === "failed" && <span className="w-full text-[12px] text-slate">{AUTO_AGENT.failed}</span>}
    </div>
  );
}
