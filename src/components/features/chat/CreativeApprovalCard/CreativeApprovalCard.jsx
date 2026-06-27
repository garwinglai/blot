"use client";

import { useState } from "react";
import { mutate } from "swr";
import { ExclamationCircleIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui/Button";
import { useIsCreativeCardSuperseded } from "../GeneratedImageCard/SupersededCreativesContext";

/**
 * CreativeApprovalCard — HITL approval for adding a fresh creative to a live ad set
 * (the creative refresh). Distinct from CampaignActionApprovalCard because a creative is a rich
 * object (image + copy), not a single value. On Approve it POSTs action_type "add_creative" to the
 * shared /api/campaign-actions/execute route → addCreativeToAdSet. Per feedback_no_hard_blocks the
 * learning-reset is a WARNING, never a block.
 */
export default function CreativeApprovalCard({
  pendingAction,
  messageId,
  appliedStatus = null,
  onApplied,
  onDismissed,
  onRefetchMessages,
}) {
  const payload = pendingAction?.payload || {};
  const {
    entity_type, entity_id, entity_name,
    image_url, message, headline, description, link, cta_type,
    warnings = [],
  } = payload;

  const initialPhase = appliedStatus === "applied" ? "done" : appliedStatus === "dismissed" ? "dismissed" : "idle";
  const [phase, setPhase] = useState(initialPhase);
  const [errorMessage, setErrorMessage] = useState(null);
  const messageReady = Boolean(messageId) && !String(messageId).startsWith("temp-");
  // A newer creative card for the same ad set disables this one's Approve — the owner
  // acts on the latest version, not a stale one.
  const superseded = useIsCreativeCardSuperseded(messageId);

  async function persistStatus(status, extra = {}) {
    if (!messageReady) return;
    try {
      await fetch(`/api/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pending_action_status: status, applied_changes: extra }),
      });
      onRefetchMessages?.();
    } catch (err) {
      console.error("[CreativeApprovalCard] persistStatus failed", err);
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
        body: JSON.stringify({ action_type: "add_creative", entity_type, entity_id, params: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhase("idle");
        setErrorMessage(data?.error || `Failed (${res.status})`);
        return;
      }
      setPhase("done");
      await persistStatus("applied", { execute_result: data?.result || {} });
      const campaignId = payload.campaign_id || entity_id;
      mutate(
        (key) => typeof key === "string" && (key.includes("/api/campaigns/health") || (campaignId && key.includes(String(campaignId)))),
        undefined,
        { revalidate: true },
      );
      onApplied?.(data);
    } catch (err) {
      setPhase("idle");
      setErrorMessage(err?.message || "Network error");
    }
  }

  async function handleDismiss() {
    setPhase("dismissed");
    await persistStatus("dismissed", {});
    onDismissed?.();
  }

  return (
    <div className="mt-2 rounded-lg border border-slate/15 px-4 py-3.5">
      <div className="mb-2.5">
        <p className="text-[13px] font-semibold text-ink leading-tight">
          {phase === "done" ? "Creative added" : "Add this creative"}
        </p>
        {entity_name && (
          <p className="text-[11px] text-slate/65 mt-0.5 truncate" title={entity_name}>{entity_name}</p>
        )}
      </div>

      {image_url && (
        <div className="overflow-hidden rounded-md border border-slate/10 bg-slate/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image_url} alt={headline || "Ad creative"} className="w-full max-h-72 object-contain" />
        </div>
      )}

      <div className="mt-3 space-y-1.5">
        {message && <p className="text-[12px] text-ink/85 leading-snug whitespace-pre-line">{message}</p>}
        {headline && <p className="text-[12px] font-medium text-ink">{headline}</p>}
        {description && <p className="text-[11px] text-slate/70">{description}</p>}
        {(cta_type || link) && (
          <p className="text-[10px] text-slate/55">
            {cta_type ? humanizeCta(cta_type) : "Learn more"}{link ? ` · ${prettyLink(link)}` : ""}
          </p>
        )}
      </div>

      {phase !== "done" && warnings.map((w, i) => <Warning key={i} warning={w} />)}

      {phase === "done" && (
        <>
          <p className="mt-3 text-[12px] text-ink/80">
            Meta is reviewing it now. It starts delivering once that clears.
          </p>
          <div className="mt-4 flex justify-end">
            {/* The Approve button settles into a finished state so the click has feedback. */}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600/10 text-emerald-700 text-[12px] font-medium">
              <CheckCircleIcon className="w-4 h-4" aria-hidden="true" /> Pushed
            </span>
          </div>
        </>
      )}

      {errorMessage && <p className="mt-2 text-[11px] text-apricot">{errorMessage}</p>}

      {phase !== "done" && phase !== "dismissed" && !messageReady && (
        <div className="mt-4 flex items-center justify-end gap-2 text-[12px] text-slate/55">
          <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Preparing…
        </div>
      )}

      {phase !== "done" && phase !== "dismissed" && messageReady && superseded && (
        <p className="mt-4 text-right text-[11px] text-slate/45">Replaced by a newer version below.</p>
      )}

      {phase !== "done" && phase !== "dismissed" && messageReady && !superseded && (
        <div className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <Button
            variant="ghost" size="sm"
            className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
            onClick={handleDismiss}
            disabled={phase === "applying"}
          >
            Not now
          </Button>
          <Button
            variant="primary" size="sm"
            className="!px-3 !py-1.5 !text-[12px] !rounded-md w-full sm:w-auto"
            onClick={handleApprove}
            loading={phase === "applying"}
            disabled={phase === "applying"}
          >
            Approve
          </Button>
        </div>
      )}
    </div>
  );
}

function Warning({ warning }) {
  const [open, setOpen] = useState(false);
  const headline = warning.headline || warning.text;
  const hasMore = warning.text && warning.text !== headline;
  return (
    <div className="mt-3 border-l-2 border-apricot/70 pl-3 py-0.5">
      <div className="flex items-start gap-2">
        <ExclamationCircleIcon className="w-3.5 h-3.5 text-apricot shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] text-ink/85 leading-snug">{headline}</p>
          {hasMore && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="mt-1 text-[10px] text-slate/65 hover:text-ink"
            >
              <span className="underline underline-offset-2 decoration-slate/30">{open ? "Hide" : "Why?"}</span>
            </button>
          )}
          {open && hasMore && <p className="mt-1.5 text-[11px] text-ink/75 leading-relaxed">{warning.text}</p>}
        </div>
      </div>
    </div>
  );
}

function humanizeCta(code) {
  return String(code || "").toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function prettyLink(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
