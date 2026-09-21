"use client";

import { ArrowTopRightOnSquareIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import AiLabelStep from "./AiLabelStep";
import LaunchNextSteps from "./LaunchNextSteps";
import { buildAdsManagerUrl } from "./launchSteps";

/**
 * Created on Meta, all paused. Two columns: what landed on the left, the one
 * thing still on the owner on the right.
 *
 * ⚠️ NOTHING HERE IS A RECEIPT. A "what landed" summary was the left column and
 * it earned its space by counting things the owner had just watched a checklist
 * create. It is gone. Both columns are now about what is still to do: the box
 * Meta needs ticked on the left, the steps that end in "Go live now" on the
 * right. A campaign lands PAUSED, so a modal that reads as a confirmation gets
 * closed on a campaign that never runs.
 *
 * When no ad needs the AI box the left column drops and the steps stand alone.
 */
export default function SuccessView({ result, adAccountId, goLiveStatus, goLiveError, onGoLive, onClose }) {
  const url = buildAdsManagerUrl(adAccountId, result?.metaCampaignId);
  const held = (result?.creativeWarnings || []).length > 0;
  const busy = goLiveStatus === "busy";
  const aiAds = result?.aiLabelAds || [];

  if (goLiveStatus === "done") {
    return (
      <div className="space-y-5">
        <Heading
          title="You're live"
          note="Your campaign is running in Meta now."
          url={url}
        />
        <div className={aiAds.length ? "grid gap-4 sm:grid-cols-2" : ""}>
          <AiLabelStep ads={aiAds} total={result?.aiLabelTotal || 0} />
          <LaunchNextSteps
            ads={aiAds}
            adAccountId={adAccountId}
            businessId={result?.businessId || null}
            alreadyLive
          />
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg bg-plum px-4 py-2 text-[13px] font-medium text-on-plum transition-colors hover:bg-plum/90">
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Heading
        title={held ? "Campaign created, paused" : "Campaign pushed to Meta"}
        note={held
          ? "Your campaign and ad sets are in your Meta account, paused. The ads finish once your Meta app is approved."
          : "Paused in your Meta account. Nothing spends yet."}
        url={url}
      />

      <div className={aiAds.length ? "grid gap-4 sm:grid-cols-2" : ""}>
        <AiLabelStep ads={aiAds} total={result?.aiLabelTotal || 0} />
        <LaunchNextSteps
          ads={aiAds}
          adAccountId={adAccountId}
          businessId={result?.businessId || null}
          canGoLive={!held}
        />
      </div>

      {goLiveStatus === "error" && goLiveError && (
        <p className="text-[12px] text-apricot-deep">{goLiveError}</p>
      )}

      {held ? (
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-[13px] font-medium text-slate transition-colors hover:bg-slate/5">
            Done
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg px-4 py-2 text-[13px] font-medium text-slate transition-colors hover:bg-slate/5 disabled:opacity-50"
          >
            Go live later
          </button>
          <button
            type="button"
            onClick={onGoLive}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-plum px-5 py-2 text-[13px] font-medium text-on-plum transition-colors hover:bg-plum/90 disabled:cursor-not-allowed disabled:bg-slate/30"
          >
            {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cream border-t-transparent" />}
            {busy ? "Going live…" : "Go live now"}
          </button>
        </div>
      )}
    </div>
  );
}

function Heading({ title, note, url }) {
  return (
    <div className="flex items-start gap-3">
      <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-sage" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-plum hover:underline"
          >
            View in Meta
            <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
          </a>
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-slate">{note}</p>
      </div>
    </div>
  );
}

