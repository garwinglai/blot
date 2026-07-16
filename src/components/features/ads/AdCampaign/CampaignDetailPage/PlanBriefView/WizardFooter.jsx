"use client";

import { CheckIcon, CheckCircleIcon } from "@heroicons/react/24/solid";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

// Wizard collapse (BLOT-GENERIC-STRATEGIST-PLAN.md §4.5): the locked 3-step
// ladder is gone. A draft plan is one live panel; the sections (Plan /
// Creatives / Review) are free navigation, never locked behind a status. The
// footer carries the three real confirm points:
//   1. Build the ads  — start the creative phase (shown until a cohort exists)
//   2. Review         — reveal the launch-readiness step (shown once creatives
//      are staged); this is what unhides the Review dot
//   3. Launch to Meta — push (runs the cohort→Meta bridge itself), gated on
//      creatives being ready + pre-launch hard gates + compliance ack
//
// The Review dot stays hidden until the user advances to it — the default view
// is two steps (Plan · Creatives). The launch-readiness checklist (pixel, Meta
// account, funding) only matters once the ads exist, so we don't surface it
// before then.
const STEPS = [
  { key: "plan", label: "Campaign" },
  { key: "creative", label: "Ads" },
  { key: "launch", label: "Review" },
];

// Ad Sets flow (NEXT_PUBLIC_AD_SETS_FLOW): a 4th surface, and everything is
// generated at plan time — so the footer is one button ("Review"), never a
// sequenced Build/Review/Launch. All four dots are always visible (free nav).
const STEPS_WITH_ADSETS = [
  { key: "plan", label: "Campaign" },
  { key: "adsets", label: "Ad sets" },
  { key: "creative", label: "Ads" },
  { key: "launch", label: "Review" },
];

// Ad Sets flow action: no "Build the ads" step (creatives are eager-generated).
// One button that's "Review" (enabled once plan + ad sets + creatives are all
// ready) and becomes "Launch to Meta" on the Review step.
function actionForAdSetsFlow({ onReview, onPush, onViewCampaign, isLaunched, onReviewStep, reviewReady, launchBlocked }) {
  if (isLaunched) return { label: "View Campaign", handler: onViewCampaign, disabled: !onViewCampaign, nav: true };
  if (onReviewStep) return { label: "Launch to Meta", handler: launchBlocked ? null : onPush, disabled: launchBlocked };
  return { label: "Review", handler: reviewReady ? onReview : null, disabled: !reviewReady };
}

// The single primary action. Sequenced: "Build the ads" while the cohort is
// empty → "Review" once creatives are staged (advances to and reveals the
// Review step) → "Launch to Meta" once the user is on the Review step. Both
// Review and Launch disable (not hide) on unmet gates so the user can see
// what's left rather than wondering where the button went.
//
// The launch button ALWAYS reads "Launch to Meta" — never "Launch anyway".
// Clicking it always re-runs the pre-launch checks, so any soft warning is
// shown again in the modal; "Launch anyway" lives only inside that modal as the
// explicit confirm. (Previously the footer flipped to "Launch anyway" once a
// warning was pending, which let a one-click launch skip the warning entirely.)
function actionFor({
  onStartCreatives,
  onReview,
  onPush,
  onViewCampaign,
  creativesReady,
  cohortEmpty,
  creativePhaseStarted,
  isLaunched,
  onReviewStep,
  hardGateBlocked,
  complianceBlocked,
}) {
  // Launched: the plan brief stays as a record; the action jumps to the live
  // campaign (a different surface), not a dead-ended disabled "Launched".
  if (isLaunched)
    return {
      label: "View Campaign",
      handler: onViewCampaign,
      disabled: !onViewCampaign,
      nav: true,
    };
  // "Build the ads" shows only before the creative phase begins. Once it's
  // started (phase_state exists) the button hands off to the disabled "Review"
  // step — even while the cohort is still empty and Blot is filling boxes — so
  // it never falls back to a re-clickable "Build the ads".
  if (cohortEmpty && !creativePhaseStarted) {
    return { label: "Build the ads", handler: onStartCreatives, disabled: false };
  }
  // Creatives are staged but the user hasn't opened the Review step yet —
  // advance them to it. Disabled until every ad is complete.
  if (!onReviewStep) {
    return {
      label: "Review",
      handler: creativesReady ? onReview : null,
      disabled: !creativesReady,
    };
  }
  // On the Review step — the launch confirm.
  const blocked = !creativesReady || hardGateBlocked || complianceBlocked;
  return {
    label: "Launch to Meta",
    handler: blocked ? null : onPush,
    disabled: blocked,
  };
}

export default function WizardFooter({
  status,
  onStartCreatives,
  onReview,
  onPush,
  // Post-launch: jumps to the live campaign in the Campaigns panel.
  onViewCampaign,
  busy,
  success,
  creativesReady = true,
  cohortEmpty = false,
  // True once the creative phase has begun (phase_state written). Keeps the
  // primary button on the disabled "Review" step instead of re-showing
  // "Build the ads" while the cohort is still filling.
  creativePhaseStarted = false,
  // Plan step is "complete" only when every data point on the Plan page is
  // filled (budget, schedule with a start date, region, etc.) — computed by the
  // parent from the same per-row conditions the brief renders. A draft existing
  // is NOT enough; an unset schedule leaves Plan unchecked.
  planComplete = false,
  viewedStep,
  onStepClick,
  // The Review step stays hidden until the user advances to it (default view is
  // Plan · Creatives). True once revealed, once the plan is launched, or when
  // the user is already viewing the Review step.
  reviewRevealed = false,
  // Pre-launch hard-gate state (Meta account / page / funding source) and
  // compliance ack. Either unmet disables launch.
  hardGateBlocked = false,
  complianceBlocked = false,
  // Ad Sets flow (NEXT_PUBLIC_AD_SETS_FLOW): 4 always-visible tabs + single
  // Review button; creatives are eager-generated so there's no Build step.
  adSetsFlow = false,
  adSetsReady = true,
  // Every ad set carries at least one complete ad. A manually-added set with no
  // ads can't launch (Meta rejects an empty ad set), so this blocks launch on
  // top of creativesReady. Defaults true so the legacy single-set flow is a no-op.
  adSetsCovered = true,
}) {
  const isLaunched = status === "pushed" || !!success;
  const onReviewStep = viewedStep === "launch";
  // Ad Sets flow shows all four dots always (free nav). Legacy flow hides the
  // Review dot until it's been revealed (or the plan is launched).
  const steps = adSetsFlow
    ? STEPS_WITH_ADSETS
    : reviewRevealed || onReviewStep || isLaunched
      ? STEPS
      : STEPS.filter((s) => s.key !== "launch");
  const viewedIdx = steps.findIndex((s) => s.key === viewedStep);
  const action = adSetsFlow
    ? actionForAdSetsFlow({
        onReview, onPush, onViewCampaign, isLaunched, onReviewStep,
        reviewReady: planComplete && adSetsReady && creativesReady,
        launchBlocked: !creativesReady || !adSetsCovered || hardGateBlocked || complianceBlocked,
      })
    : actionFor({
        onStartCreatives,
        onReview,
        onPush,
        onViewCampaign,
        creativesReady,
        cohortEmpty,
        creativePhaseStarted,
        isLaunched,
        onReviewStep,
        hardGateBlocked,
        complianceBlocked,
      });
  // Hint next to the button while Review is the action but still disabled
  // (creatives not complete). Tells the user what unlocks the button rather
  // than leaving a dead grey button unexplained. Hidden during the loading
  // state, and while ads are still generating — the "Generating creatives…"
  // banner on each page already carries that, so the footer stays quiet.
  const generatingAds = adSetsFlow && creativePhaseStarted && !creativesReady;
  const showCompleteHint = !busy && action.label === "Review" && action.disabled && !generatingAds;
  const hintText = "complete to review";

  // Per-step completion. Plan is complete only when every data point on the
  // Plan page is filled (planComplete) — not merely because a draft exists.
  // Creatives are complete once the cohort has ready ads. Review is complete
  // once the plan is launched, or every pre-launch gate + compliance is cleared
  // and creatives are ready (i.e. launch is unblocked).
  const completedFor = (key) => {
    if (key === "plan") return planComplete;
    if (key === "adsets") return adSetsReady;
    if (key === "creative") return !cohortEmpty && creativesReady;
    if (key === "launch") {
      return (
        isLaunched ||
        (!cohortEmpty && creativesReady && adSetsCovered && !hardGateBlocked && !complianceBlocked)
      );
    }
    return false;
  };

  return (
    <div className="bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      <div className="px-4 py-3 max-w-2xl mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex items-center gap-2 min-w-0">
          {steps.map((step, i) => {
            // Tabs stay navigable after launch — the brief becomes a read-only
            // record, but the user can still click back through Campaign / Ad
            // sets / Ads to review what shipped. (Editing is gated separately by
            // the brief's isEditable, not by hiding navigation.)
            const clickable = !!onStepClick;
            const isViewed = i === viewedIdx;
            return (
              <div key={step.key} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clickable ? () => onStepClick(step.key) : undefined}
                  disabled={!clickable}
                  aria-current={isViewed ? "step" : undefined}
                  className={`flex items-center gap-2 rounded-full px-2 py-1 transition-colors ${
                    isViewed
                      ? "bg-plum/10"
                      : clickable
                        ? "hover:bg-slate/5 cursor-pointer"
                        : "cursor-default"
                  }`}
                >
                  <SectionDot viewed={isViewed} completed={completedFor(step.key)} />
                  <span
                    className={`text-[12px] ${isViewed ? "font-semibold text-ink" : "text-slate"}`}
                  >
                    {step.label}
                  </span>
                </button>
                {i < steps.length - 1 && <span className="text-slate/30 text-[10px] mx-1">·</span>}
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {showCompleteHint && (
            <span className="text-[12px] text-slate whitespace-nowrap">{hintText}</span>
          )}
          <button
            type="button"
            onClick={() => action.handler && action.handler()}
            disabled={action.disabled || busy || !action.handler}
            className={
              action.nav
                ? // Launched: a green "done" affirmation that also navigates to the
                  // live campaign. Stays green, shows an arrow, and is clickable.
                  "px-4 py-2 rounded-lg bg-sage text-cream text-[13px] font-medium hover:bg-sage/90 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 disabled:bg-slate/30 disabled:cursor-not-allowed"
                : "px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
            }
          >
            {action.nav && <CheckIcon className="w-3.5 h-3.5" strokeWidth={3} />}
            {busy ? "Working…" : action.label}
            {action.nav && <ArrowRightIcon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}

function SectionDot({ viewed, completed }) {
  // Four states:
  //   active + complete   → plum ring with a check inside
  //   active + incomplete → plum ring only (no dot, no ping)
  //   done + inactive     → filled plum check
  //   inactive            → quiet grey ring
  if (viewed && completed) {
    return (
      <span className="w-4 h-4 rounded-full border-2 border-plum bg-paper flex items-center justify-center">
        <CheckIcon className="w-2.5 h-2.5 text-plum" strokeWidth={3} />
      </span>
    );
  }
  if (viewed) {
    return <span className="w-4 h-4 rounded-full border-2 border-plum bg-paper" />;
  }
  if (completed) {
    return <CheckCircleIcon className="w-4 h-4 text-plum" />;
  }
  return <span className="w-4 h-4 rounded-full border-2 border-slate/30" />;
}
