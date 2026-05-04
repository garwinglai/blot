"use client";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Launch" },
];

// Maps plan.status (+ creatives readiness) → wizard step.
// approved + missing-creatives → "creative", approved + ready → "launch".
function statusToStep(status, creativesReady) {
  if (status === "approved") return creativesReady ? "launch" : "creative";
  if (status === "pushed") return null;
  return "plan";
}

// Action for the current state. The Creatives step shares the Push button
// but disables it until every ad set has at least one image — the missing
// ad set names get surfaced in the disabled-button hint above.
function actionFor({ status, onApprove, onPush, hasWarning, creativesReady, isLaunched }) {
  if (isLaunched) return { label: "Launched", handler: null, disabled: true };
  if (status === "draft") return { label: "Approve plan", handler: onApprove, disabled: false };
  if (status === "approved") {
    if (!creativesReady) {
      return { label: "Push to Meta", handler: onPush, disabled: true };
    }
    return {
      label: hasWarning ? "Launch anyway" : "Push to Meta",
      handler: onPush,
      disabled: false,
    };
  }
  if (status === "pushed") return { label: "Launched", handler: null, disabled: true };
  return { label: "Approve plan", handler: onApprove, disabled: false };
}

export default function WizardFooter({
  status, onApprove, onPush, busy, error, blocked, warning, success,
  creativesReady = true, missingAdSets = [],
}) {
  const currentStep = statusToStep(status, creativesReady);
  const action = actionFor({ status, onApprove, onPush, hasWarning: !!warning, creativesReady, isLaunched: status === "pushed" || !!success });

  // Once a push succeeded, the plan flips to status="pushed" and SWR
  // refetches — but until that lands, lean on the local `success` flag so
  // the launched panel paints immediately on click.
  const isLaunched = status === "pushed" || !!success;

  // While we're on the creative step, replace the warning/error stack with a
  // "what's missing" hint so the user knows why Push is disabled.
  const creativeHint = !creativesReady && status === "approved" && !blocked && !warning && !isLaunched
    ? `Add at least one image to: ${missingAdSets.join(", ")}.`
    : null;

  return (
    <div className="bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      {isLaunched ? (
        <LaunchedPanel success={success} />
      ) : blocked ? (
        <NoticePanel notice={blocked} tone="block" />
      ) : warning ? (
        <NoticePanel notice={warning} tone="warn" />
      ) : error ? (
        <div className="px-4 py-2 max-w-2xl mx-auto">
          <p className="text-[12px] text-apricot leading-relaxed">{error}</p>
        </div>
      ) : creativeHint ? (
        <div className="px-4 py-2 max-w-2xl mx-auto">
          <p className="text-[12px] text-slate/70 leading-relaxed">{creativeHint}</p>
        </div>
      ) : null}
      <div className="px-4 py-3 max-w-2xl mx-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-2 min-w-0">
          {STEPS.map((step, i) => {
            const currentIdx = STEPS.findIndex((s) => s.key === currentStep);
            const state = currentIdx === -1 ? "done" : i < currentIdx ? "done" : i === currentIdx ? "active" : "future";
            return (
              <div key={step.key} className="flex items-center gap-2">
                <StepDot state={state} />
                <span className={`text-[12px] ${state === "active" ? "font-medium text-ink" : state === "done" ? "text-slate" : "text-slate/50"}`}>
                  {step.label}
                </span>
                {i < STEPS.length - 1 && <span className="text-slate/30 text-[10px] mx-1">━━━</span>}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => action.handler && action.handler()}
          disabled={action.disabled || busy || !action.handler}
          className="px-4 py-2 rounded-lg bg-plum text-paper text-[13px] font-medium hover:bg-plum/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
        >
          {busy ? "Working…" : action.label}
        </button>
      </div>
    </div>
  );
}

function LaunchedPanel({ success }) {
  const campaigns = success?.campaignsCreated || 0;
  const adSets = success?.adSetsCreated || 0;
  const ads = success?.adsCreated || 0;
  const warnings = success?.creativeWarnings || [];
  const devModeWarning = warnings.find((w) => w?.type === "app_in_dev_mode");

  const parts = [];
  if (campaigns > 0) parts.push(`${campaigns} campaign${campaigns === 1 ? "" : "s"}`);
  if (adSets > 0) parts.push(`${adSets} ad set${adSets === 1 ? "" : "s"}`);
  if (ads > 0) parts.push(`${ads} ad${ads === 1 ? "" : "s"}`);
  const detail = parts.length
    ? `${parts.join(" · ")} created on Meta. They're paused — review and turn them on in Meta Ads Manager.`
    : "Campaign pushed to Meta. It's paused — review and turn it on in Meta Ads Manager.";

  return (
    <div className="px-4 py-3 max-w-2xl mx-auto">
      <p className="text-[12px] font-medium text-emerald-700 leading-relaxed">Launched</p>
      <p className="mt-0.5 text-[12px] text-ink/70 leading-relaxed">{detail}</p>
      {devModeWarning && (
        <p className="mt-1.5 text-[11px] text-amber-700 leading-relaxed">
          Ads were not created — your Meta App is in Development mode. Once Meta approves the app for Live mode, ad creation will work without changes.
        </p>
      )}
    </div>
  );
}

function NoticePanel({ notice, tone }) {
  const titleColor = tone === "block" ? "text-apricot" : "text-amber-700";
  return (
    <div className="px-4 py-3 max-w-2xl mx-auto">
      <p className={`text-[12px] font-medium leading-relaxed ${titleColor}`}>
        {notice.title}
      </p>
      {notice.reason && (
        <p className="mt-0.5 text-[12px] text-ink/70 leading-relaxed">
          {notice.reason}
        </p>
      )}
      {notice.steps?.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-[12px] text-ink/65 leading-relaxed list-disc pl-4">
          {notice.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StepDot({ state }) {
  if (state === "done") {
    return <span className="w-4 h-4 rounded-full bg-plum flex items-center justify-center text-paper text-[9px]">✓</span>;
  }
  if (state === "active") {
    return (
      <span className="relative w-4 h-4 rounded-full border-2 border-plum bg-paper flex items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-plum animate-ping opacity-25" />
        <span className="relative w-1.5 h-1.5 rounded-full bg-plum" />
      </span>
    );
  }
  return <span className="w-4 h-4 rounded-full border-2 border-slate/25" />;
}
