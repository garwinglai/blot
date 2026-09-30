"use client";

import InfoTip from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit/InfoTip";
import { NeedsInput } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit/SettingField";

/**
 * Label + hint live on one row, regular weight, quiet color.
 *
 * `as` controls the wrapping element. Defaults to `label` because most
 * fields wrap an input/textarea/select where label-click-to-focus is
 * desirable. Pass `as="div"` for fields whose child is a `<button>` —
 * a button inside a label inherits the label's clickable region, which
 * surprises users who click the header row and end up opening modals.
 *
 * `info` (optional): static "what is this" help, behind the same "i" the
 * campaign and ad set pages use. Click rather than hover — a hover tooltip
 * cannot be read on a touch screen.
 *
 * `needed` is the launch blocker, and it is not the same as `required`.
 * `required` marks a field Meta will not accept empty — a permanent property of
 * the field. `needed` says THIS ad is missing it right now, and it comes from
 * lib/ads/plan/completeness, the same read the nav tree and the launch footer
 * use. A field can be required and already filled, and then it carries no mark.
 *
 * `lock` (optional): the sentence saying why this field is read-only here (a
 * live ad, see adFormSource). It leads the "i" note, the same way SettingField
 * does, and everything inside the field is disabled by a fieldset, so each
 * input does not need to be taught about it.
 *
 * `saving` vs `updating`: saving is the user's own keystrokes going out;
 * updating is an approved Blot change coming in. Different directions, so they
 * say different things — "the field went quiet for a second" should never be
 * the only signal that a change the user approved is landing.
 */
export default function FieldShell({
  label,
  hint,
  info,
  saving,
  updating,
  error,
  as = "label",
  required = false,
  needed = false,
  lock = null,
  children,
}) {
  const Wrapper = as;
  const note = lock && info ? (
    <>
      <span className="block text-ink/85">{lock}</span>
      <span className="mt-1.5 block">{info}</span>
    </>
  ) : (lock || info);

  return (
    <Wrapper className="block">
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <span className="text-[13px] text-ink font-medium leading-tight">
          {label}
          {required && (
            <span className="text-apricot ml-0.5" aria-hidden="true">*</span>
          )}
          {note && <span className="ml-1.5"><InfoTip label={label}>{note}</InfoTip></span>}
        </span>
        <span className="shrink-0 flex items-baseline gap-2 text-[11px]">
          {needed && !saving && !updating && <NeedsInput />}
          {updating && <span className="text-[10px] text-plum">updating…</span>}
          {saving && !updating && <span className="text-[10px] text-slate">saving…</span>}
          {error && !saving && !updating && <span className="text-[10px] text-apricot-deep">{error}</span>}
          {/*
            Hint accepts either a string (rendered in quiet slate) or a React
            element (rendered as-is so child can own its color — e.g. the
            CharCounter's yellow/red zone signals).
          */}
          {hint && (
            typeof hint === "string"
              ? <span className="text-slate">{hint}</span>
              : hint
          )}
        </span>
      </div>
      {/* Same ring the settings pages use, so a blocked field looks identical
          whichever of the three pages it is on. */}
      <div className={needed ? "rounded-lg ring-2 ring-apricot-deep/60" : undefined}>
        {lock ? <fieldset disabled className="m-0 min-w-0 border-0 p-0">{children}</fieldset> : children}
      </div>
    </Wrapper>
  );
}
