"use client";

import { useState } from "react";
import { mutate } from "swr";
import { DocumentTextIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * CampaignActionApprovalCard — unified HITL approval surface for the five
 * Phase 4E campaign actions: pause, resume, scale, duplicate, revert.
 *
 * Follows the PlanEditApprovalCard visual language (Shell + warnings + buttons).
 *
 * Per feedback_no_hard_blocks: warnings display on the card with their cited
 * sources, but the Approve button stays live — user has final say.
 *
 * Per feedback_notification_dismissal_ux: proactive cards (is_proactive=true)
 * render a snooze selector. Snooze sends action_type='dismissed' with the
 * chosen snooze_until + scope so the cron watcher respects the user's choice.
 */

const SNOOZE_PRESETS = [
  { id: "day_1", label: "Remind me tomorrow", hours: 24, scope: "entity" },
  { id: "day_3", label: "Remind me in 3 days", hours: 24 * 3, scope: "entity" },
  { id: "day_7", label: "Remind me in 7 days", hours: 24 * 7, scope: "entity" },
  { id: "not_again", label: "Don't remind again for this campaign", hours: 24 * 365, scope: "entity" },
  { id: "mute_48h", label: "Mute all of these for 48 hours", hours: 48, scope: "action_type_all" },
];

const ACTION_VERBS = {
  pause: "Pause",
  resume: "Resume",
  scale: "Scale budget",
  duplicate: "Duplicate",
  revert: "Revert budget",
  archive: "Archive (permanent)",
};

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

export default function CampaignActionApprovalCard({
  pendingAction,
  messageId,
  appliedStatus = null,
  appliedResult = null,
  onApplied,
  onDismissed,
  onRefetchMessages,
}) {
  const payload = pendingAction?.payload || {};
  const {
    action_type,
    entity_type,
    entity_id,
    entity_name,
    warnings = [],
    is_proactive = false,
    confirmation_required = false,
  } = payload;

  // If the message metadata already records an applied or dismissed status,
  // the card renders its terminal state on mount. This survives reloads,
  // navigation, and logouts — the click isn't a local-state-only decision.
  const initialPhase = appliedStatus === "applied"
    ? "done"
    : appliedStatus === "dismissed"
      ? "dismissed"
      : "idle";

  const [phase, setPhase] = useState(initialPhase);
  const [errorMessage, setErrorMessage] = useState(null);
  // Persist the full execute response (including new_plan_id + new_meta_campaign_id)
  // so the duplicate CTA works across page reloads.
  const [executeResult, setExecuteResult] = useState(appliedResult || null);
  const [resultSummary, setResultSummary] = useState(
    appliedStatus === "applied"
      ? buildResultSummary(action_type, payload, appliedResult || {})
      : appliedStatus === "dismissed"
        ? "Dismissed."
        : null
  );
  const [showSnooze, setShowSnooze] = useState(false);
  // Irreversible actions (archive) require an explicit second-click confirm
  // to guard against misclicks. Toggled when the user hits the initial
  // "Archive…" button; reveals "Yes, archive permanently" + "Cancel".
  const [confirmingIrreversible, setConfirmingIrreversible] = useState(false);
  const { openPanel } = useWorkspace();

  const messageReady = Boolean(messageId) && !String(messageId).startsWith("temp-");

  async function persistStatus(status, extra = {}) {
    if (!messageReady) return;
    try {
      await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pending_action_status: status,
          applied_changes: extra,
        }),
      });
      onRefetchMessages?.();
    } catch (err) {
      // Non-fatal: local state already reflects the decision. Logging so we
      // can diagnose if reload-persistence breaks.
      console.error("[CampaignActionApprovalCard] persistStatus failed", err);
    }
  }

  async function handleApprove() {
    if (!messageReady) return;
    setPhase("applying");
    setErrorMessage(null);
    try {
      const res = await fetch("/api/campaign-actions/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_type,
          entity_type,
          entity_id,
          params: payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhase("idle");
        setErrorMessage(data?.error || `Failed (${res.status})`);
        return;
      }
      // Merge result + top-level new_plan_id so the CTA (and reload restoration)
      // both have everything they need from one object.
      const persistedResult = {
        ...(data?.result || {}),
        ...(data?.new_plan_id && { new_plan_id: data.new_plan_id }),
      };
      setExecuteResult(persistedResult);
      setResultSummary(buildResultSummary(action_type, payload, data));
      setPhase("done");
      // Persist the applied status on the message metadata so reloading the
      // page does NOT re-render the approval buttons. Without this the card
      // reverts to idle on refresh because phase is just local state.
      await persistStatus("applied", { execute_result: persistedResult });
      // Trigger SWR revalidation so the campaign panel, history log, and any
      // campaign-scoped UI reflects the new state without a page reload.
      const campaignId = payload.campaign_id || payload.entity_id;
      mutate(
        (key) => typeof key === "string" && (
          key.includes(`/api/meta/campaigns`)
          || key.includes(`/api/campaigns/health`)
          || key.includes(`/api/campaigns?`)
          || (campaignId && key.includes(String(campaignId)))
        ),
        undefined,
        { revalidate: true }
      );
      onApplied?.(data);
    } catch (err) {
      setPhase("idle");
      setErrorMessage(err?.message || "Network error");
    }
  }

  async function handleDismiss(preset) {
    setPhase("applying");
    setErrorMessage(null);
    const now = new Date();
    const snoozeUntil = new Date(now.getTime() + preset.hours * 3600 * 1000).toISOString();
    try {
      const res = await fetch("/api/campaign-actions/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_type: "dismissed",
          entity_type,
          entity_id,
          params: {
            snoozed_action_type: action_type,
            snoozed_entity_id: entity_id,
            scope: preset.scope,
            snooze_until: snoozeUntil,
            campaign_id: payload.campaign_id || null,
            original_reason: payload.reason || null,
          },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setPhase("idle");
        setErrorMessage(data?.error || "Failed to save snooze");
        return;
      }
      setPhase("dismissed");
      setResultSummary(`Snoozed: ${preset.label.toLowerCase()}.`);
      await persistStatus("dismissed", { snooze: { scope: preset.scope, until: snoozeUntil } });
      onDismissed?.(preset);
    } catch (err) {
      setPhase("idle");
      setErrorMessage(err?.message || "Network error");
    }
  }

  if (phase === "done") {
    const newPlanId = executeResult?.new_plan_id;
    const newMetaCampaignId = executeResult?.new_meta_campaign_id;
    const showDuplicateCta = action_type === "duplicate" && (newPlanId || newMetaCampaignId);
    return (
      <Shell action_type={action_type} entity_name={entity_name}>
        <p className="mt-2 text-[11px] italic text-slate/60">{resultSummary || "Done."}</p>
        {showDuplicateCta && (
          <button
            type="button"
            onClick={() => {
              if (newPlanId) openPanel("plan", { planId: newPlanId });
              else openPanel("campaigns", { campaignId: newMetaCampaignId });
            }}
            className="mt-3 flex items-center gap-3 px-4 py-3 rounded-xl border border-slate/15 hover:border-plum/30 hover:bg-plum/3 transition-colors w-full text-left"
          >
            <DocumentTextIcon className="w-5 h-5 text-plum/50 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-ink">Review new plan</p>
              <p className="text-[11px] text-slate/50 truncate">{payload.new_name || "Duplicated campaign"}</p>
            </div>
            <ChevronRightIcon className="w-4 h-4 text-slate/30 shrink-0" />
          </button>
        )}
      </Shell>
    );
  }

  if (phase === "dismissed") {
    return (
      <Shell action_type={action_type} entity_name={entity_name}>
        <p className="mt-2 text-[11px] italic text-slate/60">{resultSummary}</p>
      </Shell>
    );
  }

  return (
    <Shell action_type={action_type} entity_name={entity_name}>
      <ActionSummary payload={payload} />

      {warnings.length > 0 && <WarningsList warnings={warnings} />}

      {is_proactive && !showSnooze && (
        <p className="mt-2 text-[11px] text-slate/60 italic">
          Blot will keep surfacing this opportunity.{" "}
          <button
            type="button"
            onClick={() => setShowSnooze(true)}
            className="underline underline-offset-2 hover:text-ink/70"
          >
            Snooze reminders?
          </button>
        </p>
      )}

      {showSnooze && (
        <SnoozeSelector
          onPick={handleDismiss}
          onCancel={() => setShowSnooze(false)}
          disabled={phase === "applying"}
        />
      )}

      {errorMessage && <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>}

      {!showSnooze && (
        <div className="mt-3 flex items-center justify-end gap-2">
          {!messageReady && <span className="mr-auto text-[10px] text-slate/50 italic">saving</span>}
          {confirmation_required && confirmingIrreversible ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="!px-3 !py-1 !text-[11px] !rounded-md"
                onClick={() => setConfirmingIrreversible(false)}
                disabled={phase === "applying"}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!px-3 !py-1 !text-[11px] !rounded-md !bg-apricot hover:!bg-apricot/90"
                onClick={handleApprove}
                loading={phase === "applying"}
                disabled={phase === "applying" || !messageReady}
              >
                Yes, {action_type} permanently
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="!px-3 !py-1 !text-[11px] !rounded-md"
                onClick={() => handleDismiss({ id: "once", hours: 0, scope: "entity", label: "Not now" })}
                disabled={phase === "applying"}
              >
                Not now
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!px-3 !py-1 !text-[11px] !rounded-md"
                onClick={() => {
                  if (confirmation_required) {
                    setConfirmingIrreversible(true);
                  } else {
                    handleApprove();
                  }
                }}
                loading={phase === "applying"}
                disabled={phase === "applying" || !messageReady}
              >
                {confirmation_required ? `${capitalize(action_type)}…` : "Approve"}
              </Button>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Shell({ action_type, entity_name, children }) {
  const verb = ACTION_VERBS[action_type] || "Campaign action";
  return (
    <div className="mt-2 rounded-lg border border-slate/15 px-4 py-3">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <p className="text-[10px] uppercase tracking-[0.12em] text-slate/55">{verb}</p>
        {entity_name && (
          <p className="text-[11px] text-slate truncate max-w-[60%]" title={entity_name}>
            {entity_name}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

function ActionSummary({ payload }) {
  const { action_type } = payload;

  if (action_type === "scale" || action_type === "revert") {
    const from = payload.current_budget_cents;
    const to = payload.new_budget_cents;
    const baseline = payload.baseline_cpa_cents;
    const rise = payload.rise_pct;
    return (
      <div className="space-y-1.5 text-[12px] text-ink/80 leading-relaxed">
        <p>
          Budget: <strong>${Math.round((from || 0) / 100)}</strong> →{" "}
          <strong>${Math.round((to || 0) / 100)}</strong>
          {payload.increase_pct != null && (
            <span className="text-slate/70"> ({payload.increase_pct > 0 ? "+" : ""}{payload.increase_pct}%)</span>
          )}
        </p>
        {baseline != null && (
          <p className="text-slate/70">
            Pre-scale CPA baseline: <strong>${(baseline / 100).toFixed(2)}</strong>
            {rise != null && <span> (current runs {rise > 0 ? "+" : ""}{rise}%)</span>}
          </p>
        )}
        {payload.reason && <p className="text-slate/70 italic">{payload.reason}</p>}
      </div>
    );
  }

  if (action_type === "duplicate") {
    return (
      <div className="space-y-1.5 text-[12px] text-ink/80 leading-relaxed">
        <p>
          Duplicate <strong>{payload.entity_name}</strong> as <strong>{payload.new_name}</strong>.
        </p>
        {payload.reason && <p className="text-slate/70 italic">{payload.reason}</p>}
      </div>
    );
  }

  // pause / resume
  return (
    <div className="space-y-1.5 text-[12px] text-ink/80 leading-relaxed">
      <p>
        {action_type === "pause" ? "Pause" : "Resume"} the {payload.entity_type} on Meta.
      </p>
      {payload.reason && <p className="text-slate/70 italic">{payload.reason}</p>}
    </div>
  );
}

function WarningsList({ warnings }) {
  return (
    <div className="mt-2 space-y-2 rounded-md border border-amber-500/20 bg-amber-50/40 px-3 py-2">
      {warnings.map((w, i) => (
        <div key={i}>
          <p className="text-[12px] text-ink/80 leading-relaxed">{w.text}</p>
          {w.sources_cited && w.sources_cited.length > 0 && (
            <p className="text-[10px] text-slate/60 mt-0.5">
              {sourceLabel(w.source)} ({w.sources_cited.join(", ")})
            </p>
          )}
          {w.sources_cited && w.sources_cited.length === 0 && w.source && (
            <p className="text-[10px] text-slate/60 mt-0.5">{sourceLabel(w.source)}</p>
          )}
        </div>
      ))}
    </div>
  );
}

function SnoozeSelector({ onPick, onCancel, disabled }) {
  return (
    <div className="mt-3 rounded-md border border-slate/15 px-3 py-2">
      <p className="text-[11px] font-medium text-ink/80 mb-2">Stop reminding me about this</p>
      <div className="space-y-1">
        {SNOOZE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            disabled={disabled}
            className="block w-full text-left text-[11px] text-ink/70 hover:text-ink hover:bg-slate/5 rounded px-2 py-1 transition"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className="text-[10px] text-slate/60 hover:text-slate"
        >
          cancel
        </button>
      </div>
    </div>
  );
}

function sourceLabel(source) {
  switch (source) {
    case "meta_documented": return "Meta documented";
    case "practitioner_consensus": return "Practitioner consensus";
    case "blot_design": return "Blot design";
    default: return source || "";
  }
}

function buildResultSummary(action_type, payload, data) {
  if (action_type === "pause") return `Paused ${payload.entity_type} on Meta.`;
  if (action_type === "resume") return `Resumed ${payload.entity_type} on Meta.`;
  if (action_type === "archive") return `Archived ${payload.entity_type} on Meta. This is permanent.`;
  if (action_type === "scale") {
    return `Scaled to $${Math.round((payload.new_budget_cents || 0) / 100)}. Blot will watch CPA for 48h.`;
  }
  if (action_type === "revert") {
    return `Reverted to $${Math.round((payload.new_budget_cents || 0) / 100)}.`;
  }
  if (action_type === "duplicate") {
    const result = data?.result || {};
    if (result.deep_copy_fallback) {
      const reason = result.deep_copy_fallback_reason;
      if (reason === "too_many_ads") {
        return "Duplicate created as draft (structure only — Meta caps deep copy at 3 ads per sync call, and this source has more). Regenerate creatives in the new plan.";
      }
      if (reason === "dev_mode") {
        return "Duplicate created as draft (structure only — Meta's dev-mode rules blocked creative copy). Regenerate creatives in the new plan before launching.";
      }
      return "Duplicate created as draft (structure only). Regenerate creatives in the new plan.";
    }
    if (result.plan_clone_note === "source_had_no_plan") {
      return "Duplicate created on Meta (PAUSED). Source had no Blot plan, so run intake to build one for the copy.";
    }
    return "Duplicate created as draft. Review the new plan to launch.";
  }
  return "Done.";
}
