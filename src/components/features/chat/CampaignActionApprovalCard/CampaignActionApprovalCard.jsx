"use client";

import { useState } from "react";
import { mutate } from "swr";
import {
  DocumentTextIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * CampaignActionApprovalCard — unified HITL approval surface for the five
 * Phase 4E campaign actions: pause, resume, scale, duplicate, revert.
 *
 * Phase 4I.1 redesign: verb-leads hierarchy, ultra-terse primary copy,
 * warnings as plain-language chips with "Why?" disclosures, reasoning tucked
 * behind a single "Why Blot suggests this" toggle. Data contract is unchanged
 * — only the render layer.
 *
 * Per feedback_no_hard_blocks: warnings display with sources, approve stays live.
 * Per feedback_notification_dismissal_ux: proactive cards render snooze presets.
 */

const SNOOZE_PRESETS = [
  { id: "day_1", label: "Tomorrow", hours: 24, scope: "entity" },
  { id: "day_3", label: "In 3 days", hours: 24 * 3, scope: "entity" },
  { id: "day_7", label: "In a week", hours: 24 * 7, scope: "entity" },
  { id: "not_again", label: "Never again for this campaign", hours: 24 * 365, scope: "entity" },
  { id: "mute_48h", label: "Mute all of these for 48 hours", hours: 48, scope: "action_type_all" },
];

const VERB_COPY = {
  pause: "Pause this campaign",
  resume: "Resume this campaign",
  scale: "Increase daily budget",
  revert: "Roll back the budget increase",
  duplicate: "Duplicate this campaign",
  archive: "Archive permanently",
  edit_adset: "Change where this ad set runs",
  set_account_spend_cap: "Change account spend limit",
  add_creative: "Add a new creative",
};

// Meta platform codes → plain label, with the all-four = Advantage+ shorthand.
const PLATFORM_LABEL = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" };
function humanizePlatforms(list) {
  if (!Array.isArray(list) || !list.length) return "the selected placements";
  if (list.length >= 4) return "all placements (Advantage+)";
  return list.map((p) => PLATFORM_LABEL[p] || p).join(", ");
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

  const initialPhase = appliedStatus === "applied"
    ? "done"
    : appliedStatus === "dismissed"
      ? "dismissed"
      : "idle";

  const [phase, setPhase] = useState(initialPhase);
  const [errorMessage, setErrorMessage] = useState(null);
  const [executeResult, setExecuteResult] = useState(appliedResult || null);
  const [resultSummary, setResultSummary] = useState(
    appliedStatus === "applied"
      ? buildResultSummary(action_type, payload, appliedResult || {})
      : appliedStatus === "dismissed"
        ? "Dismissed."
        : null
  );
  const [showSnooze, setShowSnooze] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  // Irreversible actions (archive) require an explicit second-click confirm
  // to guard against misclicks.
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
      const persistedResult = {
        ...(data?.result || {}),
        ...(data?.new_plan_id && { new_plan_id: data.new_plan_id }),
      };
      setExecuteResult(persistedResult);
      setResultSummary(buildResultSummary(action_type, payload, data));
      setPhase("done");
      await persistStatus("applied", { execute_result: persistedResult });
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

  // ── Terminal: applied ─────────────────────────────────────────────────────
  if (phase === "done") {
    const newPlanId = executeResult?.new_plan_id;
    const newMetaCampaignId = executeResult?.new_meta_campaign_id;
    const showDuplicateCta = action_type === "duplicate" && (newPlanId || newMetaCampaignId);
    return (
      <Shell action_type={action_type} entity_name={entity_name}>
        <p className="text-[12px] text-ink/80 leading-snug">{resultSummary || "Done."}</p>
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

  // ── Terminal: dismissed ───────────────────────────────────────────────────
  if (phase === "dismissed") {
    return (
      <Shell action_type={action_type} entity_name={entity_name}>
        <p className="text-[12px] italic text-slate/60">{resultSummary}</p>
      </Shell>
    );
  }

  // ── Active (idle or applying) ─────────────────────────────────────────────
  const terse = buildTersePrimary(payload);
  const detail = buildDetail(payload);
  // Only show the "Reasoning" disclosure on proactive cards — when Blot
  // initiated the suggestion. On reactive cards (user asked for the action)
  // the user already knows why; showing Blot's reasoning reads as
  // justification and can contradict warnings surfaced alongside.
  const hasDetail = Boolean(detail) && is_proactive;

  return (
    <Shell action_type={action_type} entity_name={entity_name}>
      {action_type === "add_creative" && payload.media_type === "carousel" && Array.isArray(payload.cards) && (
        <div className="mb-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {payload.cards.map((card, i) => (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img key={i} src={card.image_url} alt={card.headline || `Card ${i + 1}`} className="w-14 h-14 rounded-md object-cover border border-slate/10 shrink-0" />
            ))}
          </div>
          {payload.message && <p className="text-[11px] text-slate/65 line-clamp-2 leading-snug mt-1.5">{payload.message}</p>}
          <p className="text-[10px] text-slate/50 mt-0.5">{payload.cards.length} cards</p>
        </div>
      )}

      {action_type === "add_creative" && payload.media_type === "video" && payload.video_url && (
        <div className="mb-2.5 flex items-start gap-2.5">
          <video
            src={payload.video_url}
            className="w-14 h-14 rounded-md object-cover border border-slate/10 shrink-0 bg-black"
            muted
            playsInline
            preload="metadata"
          />
          <div className="min-w-0">
            {payload.headline && <p className="text-[12px] font-medium text-ink truncate">{payload.headline}</p>}
            {payload.message && <p className="text-[11px] text-slate/65 line-clamp-2 leading-snug">{payload.message}</p>}
            <p className="text-[10px] text-slate/50 mt-0.5">Video</p>
          </div>
        </div>
      )}

      {action_type === "add_creative" && payload.media_type !== "carousel" && payload.media_type !== "video" && payload.image_url && (
        <div className="mb-2.5 flex items-start gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={payload.image_url} alt={payload.headline || "Creative"} className="w-14 h-14 rounded-md object-cover border border-slate/10 shrink-0" />
          <div className="min-w-0">
            {payload.headline && <p className="text-[12px] font-medium text-ink truncate">{payload.headline}</p>}
            {payload.message && <p className="text-[11px] text-slate/65 line-clamp-2 leading-snug">{payload.message}</p>}
          </div>
        </div>
      )}

      {terse && <p className="text-[13px] text-ink/85 leading-snug">{terse}</p>}

      {warnings.length > 0 && (
        <div className="mt-3 space-y-2">
          {warnings.map((w, i) => <WarningChip key={i} warning={w} />)}
        </div>
      )}

      {hasDetail && (
        <>
          <button
            type="button"
            onClick={() => setShowDetail((v) => !v)}
            className="mt-3 inline-flex items-center gap-1 text-[11px] text-slate/70 hover:text-ink transition-colors"
          >
            {showDetail
              ? <ChevronUpIcon className="w-3.5 h-3.5" />
              : <ChevronDownIcon className="w-3.5 h-3.5" />}
            <span className="underline underline-offset-2 decoration-slate/30">
              {showDetail ? "Hide reasoning" : "Reasoning"}
            </span>
          </button>
          {showDetail && (
            <div className="mt-2 pl-3 border-l-2 border-slate/20">
              <p className="text-[12px] text-ink/75 leading-relaxed">{detail}</p>
            </div>
          )}
        </>
      )}

      {showSnooze && (
        <SnoozeSelector
          onPick={handleDismiss}
          onCancel={() => setShowSnooze(false)}
          disabled={phase === "applying"}
        />
      )}

      {errorMessage && (
        <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>
      )}

      {/* While the message persists (no real id yet), the action can't be approved — so show ONE
          clear loading state for the whole footer rather than a ready-looking card with a dead
          button. Buttons appear only once the card is genuinely actionable. */}
      {!showSnooze && !messageReady && (
        <div className="mt-4 flex items-center justify-end gap-2 text-[12px] text-slate/55">
          <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          Getting this ready...
        </div>
      )}

      {!showSnooze && messageReady && (
        <div className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          {confirmation_required && confirmingIrreversible ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
                onClick={() => setConfirmingIrreversible(false)}
                disabled={phase === "applying"}
              >
                Cancel
              </Button>
              <Button
                variant="danger-solid"
                size="sm"
                className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
                onClick={handleApprove}
                loading={phase === "applying"}
                disabled={phase === "applying"}
              >
                Yes, {action_type} permanently
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
                onClick={() => {
                  if (is_proactive) setShowSnooze(true);
                  else handleDismiss({ id: "once", hours: 0, scope: "entity", label: "Not now" });
                }}
                disabled={phase === "applying"}
              >
                {is_proactive ? "Remind me later" : "Not now"}
              </Button>
              <Button
                variant={confirmation_required ? "danger" : "primary"}
                size="sm"
                className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
                onClick={() => {
                  if (confirmation_required) setConfirmingIrreversible(true);
                  else handleApprove();
                }}
                loading={phase === "applying"}
                disabled={phase === "applying"}
              >
                {confirmation_required ? "Approve..." : "Approve"}
              </Button>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────

function Shell({ action_type, entity_name, children }) {
  const verb = VERB_COPY[action_type] || "Suggested change";
  return (
    <div className="mt-2 rounded-lg border border-slate/15 px-4 py-3.5">
      <div className="mb-2.5">
        <p className="text-[13px] font-semibold text-ink leading-tight">{verb}</p>
        {entity_name && (
          <p className="text-[11px] text-slate/65 mt-0.5 truncate" title={entity_name}>
            {entity_name}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

function WarningChip({ warning }) {
  const [open, setOpen] = useState(false);
  const headline = warning.headline || shortenText(warning.text);
  const hasMore = warning.text && warning.text !== headline;
  const hasSources = Array.isArray(warning.sources_cited) && warning.sources_cited.length > 0;
  const hasExtra = hasMore || hasSources || warning.source;

  return (
    <div className="border-l-2 border-apricot/70 pl-3 py-0.5">
      <div className="flex items-start gap-2">
        <ExclamationCircleIcon className="w-3.5 h-3.5 text-apricot shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] text-ink/85 leading-snug">{headline}</p>
          {hasExtra && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="mt-1 text-[10px] text-slate/65 hover:text-ink inline-flex items-center gap-1"
            >
              <span className="underline underline-offset-2 decoration-slate/30">
                {open ? "Hide" : "Why?"}
              </span>
            </button>
          )}
          {open && (
            <div className="mt-1.5 space-y-1">
              {hasMore && (
                <p className="text-[11px] text-ink/75 leading-relaxed">{warning.text}</p>
              )}
              {hasSources && (
                <p className="text-[10px] text-slate/65">
                  Source: {sourceLabel(warning.source)} · {warning.sources_cited.join(", ")}
                </p>
              )}
              {!hasSources && warning.source && (
                <p className="text-[10px] text-slate/65">Source: {sourceLabel(warning.source)}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SnoozeSelector({ onPick, onCancel, disabled }) {
  return (
    <div className="mt-3 rounded-md border border-slate/15 px-3 py-2.5">
      <p className="text-[11px] font-medium text-ink mb-1.5">Stop reminding me</p>
      <div className="space-y-0.5">
        {SNOOZE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            disabled={disabled}
            className="block w-full text-left text-[11px] text-ink/75 hover:bg-coal/5 rounded px-2 py-1.5 transition"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className="text-[10px] text-slate/60 hover:text-ink px-2 py-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────

function buildTersePrimary(p) {
  const t = p.action_type;
  if (t === "scale" || t === "revert") {
    const from = Math.round((p.current_budget_cents || 0) / 100);
    const to = Math.round((p.new_budget_cents || 0) / 100);
    const pct = p.increase_pct != null
      ? ` (${p.increase_pct > 0 ? "+" : ""}${p.increase_pct}%)`
      : "";
    return `$${from}/day → $${to}/day${pct}.`;
  }
  if (t === "duplicate") {
    return `New plan: "${p.new_name || "Copy"}". Launches paused so you can review.`;
  }
  if (t === "edit_adset") return `${p.change_summary || `Run on ${humanizePlatforms(p.publisher_platforms)}`}. Restarts Meta's learning phase.`;
  if (t === "add_creative") return `Adds this as a new ad in ${p.entity_name || "the ad set"}, running alongside your current ads.`;
  if (t === "archive") return "I'll stop managing it. Your data stays in Meta.";
  if (t === "pause") return "Ads stop delivering. Resume anytime.";
  if (t === "resume") return "Ads start delivering again.";
  if (t === "set_account_spend_cap") {
    if (p.remove_cap) return "Removes the spending limit on your whole account.";
    return `Sets the limit on your whole account to $${Math.round((p.new_cap_cents || 0) / 100)}.`;
  }
  return "";
}

function buildDetail(p) {
  const t = p.action_type;
  if (t === "scale" || t === "revert") {
    const bits = [];
    if (p.reason) bits.push(p.reason);
    if (p.baseline_cpa_cents != null) {
      const baseline = (p.baseline_cpa_cents / 100).toFixed(2);
      const rise = p.rise_pct;
      if (rise != null) {
        bits.push(
          `Your cost per result before the last increase was $${baseline}. It's now ${rise > 0 ? "up" : "down"} ${Math.abs(rise)}%.`
        );
      } else {
        bits.push(`Your cost per result before scaling was $${baseline}.`);
      }
    }
    return bits.join(" ");
  }
  return p.reason || "";
}


function shortenText(text) {
  if (!text) return "";
  const firstSentence = text.split(/[.!?](\s|$)/)[0];
  if (firstSentence.length < 80) return firstSentence + (text.endsWith(".") ? "." : "");
  return firstSentence.slice(0, 78).trim() + "…";
}

function sourceLabel(source) {
  switch (source) {
    case "meta_documented": return "Meta docs";
    case "practitioner_consensus": return "Consensus";
    case "adaptive_math": return "Blot's math";
    case "blot_design": return "Blot";
    default: return source || "";
  }
}

function buildResultSummary(action_type, payload, data) {
  const ent = payload.entity_type === "adset" ? "ad set" : payload.entity_type;
  if (action_type === "pause") return `Paused ${ent} on Meta.`;
  if (action_type === "resume") return `Resumed ${ent} on Meta.`;
  if (action_type === "archive") return `Archived ${ent} on Meta. This is permanent.`;
  if (action_type === "edit_adset") return `Now running on ${humanizePlatforms(data?.result?.publisher_platforms || payload.publisher_platforms)}. Meta is re-learning.`;
  if (action_type === "add_creative") return `Added to ${payload.entity_name || "the ad set"}. Meta is reviewing it now and it starts delivering once that clears.`;
  if (action_type === "scale") {
    return `Scaled to $${Math.round((payload.new_budget_cents || 0) / 100)}. I'll keep an eye on your cost per result for the next couple of days.`;
  }
  if (action_type === "revert") {
    return `Reverted to $${Math.round((payload.new_budget_cents || 0) / 100)}.`;
  }
  if (action_type === "set_account_spend_cap") {
    const base = payload.remove_cap
      ? "Account spending limit removed on Meta."
      : `Account spending limit set to $${Math.round((payload.new_cap_cents || 0) / 100)} on Meta.`;
    return data?.result?.can_deliver === false
      ? `${base} The account still can't deliver — likely a billing issue to resolve in Meta.`
      : base;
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
