"use client";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Launch" },
];

// Furthest step the user has unlocked. Sticks at "launch" once status hits
// creatives_approved — the button label below is what flips back to
// "Approve creatives" if a chat edit demotes the plan.
function furthestUnlockedIdx(status) {
  if (status === "draft") return 0;
  if (status === "approved") return 1;
  if (status === "creatives_approved" || status === "pushed") return 2;
  return 0;
}

// Button label is driven purely by status, so navigating backward via the
// step dots doesn't change what the primary CTA does. Once the user reaches
// "creatives_approved", the CTA stays "Launch to Meta" until either the
// launch succeeds or a chat edit / creative change demotes the plan.
function actionFor({ status, onApprove, onApproveCreatives, onPush, hasWarning, creativesReady, isLaunched, hardGateBlocked }) {
  if (isLaunched) return { label: "Launched", handler: null, disabled: true };
  if (status === "draft") return { label: "Approve plan", handler: onApprove, disabled: false };
  if (status === "approved") {
    return {
      label: "Approve creatives",
      handler: onApproveCreatives,
      disabled: !creativesReady,
    };
  }
  if (status === "creatives_approved") {
    // Hard pre-launch gate failures (no Meta account, no page, no funding
    // source) block the launch button outright — see Phase 6 PreLaunchGates.
    if (hardGateBlocked) {
      return { label: "Launch to Meta", handler: null, disabled: true };
    }
    return {
      label: hasWarning ? "Launch anyway" : "Launch to Meta",
      handler: onPush,
      disabled: false,
    };
  }
  if (status === "pushed") return { label: "Launched", handler: null, disabled: true };
  return { label: "Approve plan", handler: onApprove, disabled: false };
}

export default function WizardFooter({
  status,
  onApprove,
  onApproveCreatives,
  onPush,
  busy,
  error,
  blocked,
  warning,
  success,
  creativesReady = true,
  missingAdSets = [],
  viewedStep,
  onStepClick,
  // Phase 6: pre-launch hard-gate state. When any hard gate fails, the
  // launch button is disabled regardless of the warning/blocked props.
  hardGateBlocked = false,
}) {
  const unlockedIdx = furthestUnlockedIdx(status);
  const viewedIdx = STEPS.findIndex((s) => s.key === viewedStep);
  const action = actionFor({
    status, onApprove, onApproveCreatives, onPush,
    hasWarning: !!warning, creativesReady, isLaunched: status === "pushed" || !!success,
    hardGateBlocked,
  });

  const isLaunched = status === "pushed" || !!success;

  // Hint copy only shows while the user is on the creatives step and hasn't
  // assigned every ad set yet. Skipped after launch and when a real error
  // / warning is already in the slot below.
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
            const state = i < unlockedIdx ? "done" : i === unlockedIdx ? "active" : "future";
            const clickable = i <= unlockedIdx && !!onStepClick && !isLaunched;
            const isViewed = i === viewedIdx;
            return (
              <div key={step.key} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clickable ? () => onStepClick(step.key) : undefined}
                  disabled={!clickable}
                  aria-current={isViewed ? "step" : undefined}
                  className={`flex items-center gap-2 rounded-full px-1 py-0.5 -mx-1 transition-colors ${
                    clickable ? "hover:bg-slate/5 cursor-pointer" : "cursor-default"
                  }`}
                >
                  <StepDot state={state} viewed={isViewed} />
                  <span className={`text-[12px] ${
                    isViewed ? "font-medium text-ink"
                    : state === "done" ? "text-slate"
                    : state === "active" ? "text-ink"
                    : "text-slate/50"
                  }`}>
                    {step.label}
                  </span>
                </button>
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

function StepDot({ state, viewed }) {
  if (state === "done") {
    return (
      <span className={`w-4 h-4 rounded-full flex items-center justify-center text-paper text-[9px] ${
        viewed ? "bg-plum ring-2 ring-plum/30" : "bg-plum"
      }`}>✓</span>
    );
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
