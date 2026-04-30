"use client";

import {
  BoltIcon,
  PauseCircleIcon,
  ExclamationTriangleIcon,
  FlagIcon,
  QuestionMarkCircleIcon,
} from "@heroicons/react/24/solid";

const ICON_TONES = {
  spending: "text-emerald-600",
  notSpending: "text-slate/60",
  unknown: "text-slate/50",
  issue: "text-apricot",
  action: "text-plum/60",
};

function Row({ iconTone, Icon, label }) {
  return (
    <span className="inline-flex w-fit items-center gap-1.5 text-[11px] text-slate whitespace-nowrap">
      <Icon className={`w-3.5 h-3.5 shrink-0 ${iconTone}`} />
      {label}
    </span>
  );
}

export default function CampaignBadges({
  isSpending = false,
  spendStatusUnknown = false,
  showSpendStatus = false,
  issuesCount = 0,
  actionsCount = 0,
}) {
  const hasAny = showSpendStatus || issuesCount > 0 || actionsCount > 0;
  if (!hasAny) return null;

  return (
    <div className="flex flex-col items-start gap-1">
      {showSpendStatus && spendStatusUnknown && (
        <Row iconTone={ICON_TONES.unknown} Icon={QuestionMarkCircleIcon} label="Spend unknown" />
      )}
      {showSpendStatus && !spendStatusUnknown && isSpending && (
        <Row iconTone={ICON_TONES.spending} Icon={BoltIcon} label="Spending" />
      )}
      {showSpendStatus && !spendStatusUnknown && !isSpending && (
        <Row iconTone={ICON_TONES.notSpending} Icon={PauseCircleIcon} label="Not spending" />
      )}
      {issuesCount > 0 && (
        <Row
          iconTone={ICON_TONES.issue}
          Icon={ExclamationTriangleIcon}
          label={issuesCount === 1 ? "1 issue" : `${issuesCount} issues`}
        />
      )}
      {actionsCount > 0 && (
        <Row
          iconTone={ICON_TONES.action}
          Icon={FlagIcon}
          label={actionsCount === 1 ? "1 action" : `${actionsCount} actions`}
        />
      )}
    </div>
  );
}
