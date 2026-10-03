"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { CheckIcon } from "@heroicons/react/20/solid";
import ProposalImagePreview from "./ProposalImagePreview";
import CompareColumns from "./CompareColumns";
import { labelOf } from "./changeLabels";

// Why a row has nothing to approve. Two different problems, so two different
// sentences — "write it again" and "it didn't come back" aren't the same news.
const UNCHANGED_NOTES = {
  same_as_current: "Came back the same as what's on the ad. Redraft for a different take.",
  not_generated: "This one didn't come back. Redraft to try again.",
};

/**
 * One reviewable part: a check, its name and a redraft button on top, then Current beside New
 * (CompareColumns). Text and pictures share that layout, so every row reads the same way.
 *
 * A row that came back identical to the ad still shows — the user ticked it, so
 * it owes them an answer — but it carries no checkbox, because there is nothing
 * to apply. Its redraft button is the whole point of it being here.
 *
 * An unticked row dims its content: it stays readable, but it is visibly out of the approval.
 */
export default function ChangeRow({ change, checked, disabled, redrafting, spent, redraftBlocked, onToggle, onRedraft, onEditImage }) {
  const unchanged = Boolean(change.unchanged);
  const Wrapper = unchanged ? "div" : "label";
  const label = labelOf(change);
  return (
    <Wrapper
      className={`block rounded-lg border p-3 transition-colors ${
        // A row that's working reads as the loudest thing on the card, since a
        // redraft can run for a while.
        redrafting
          ? "border-plum/50 bg-plum/[0.05]"
          : unchanged
            ? "border-dashed border-hairline"
            : `cursor-pointer ${checked ? "border-plum/40" : "border-hairline hover:border-slate/50"}`
      }`}
    >
      <div className="flex items-center gap-2.5">
        {!unchanged && <CheckMark checked={checked} disabled={disabled} onChange={onToggle} />}
        <p className={`text-[13px] font-medium ${unchanged ? "text-slate" : "text-ink"}`}>{label}</p>
        <span className="ml-auto">
          <RedraftButton
            onClick={onRedraft}
            disabled={disabled}
            spinning={redrafting}
            toChat={change.kind === "media"}
            spent={spent}
            blocked={redraftBlocked}
          />
        </span>
      </div>

      <div className={`mt-3 transition-opacity ${!unchanged && !checked && !redrafting ? "opacity-50" : ""}`}>
        {redrafting ? (
          <div className="space-y-1 text-[12.5px]">
            <p className="flex items-center gap-1.5 font-medium text-ink">
              <ArrowPathIcon className="h-3.5 w-3.5 shrink-0 animate-spin text-plum" aria-hidden="true" />
              Redrafting the {label.toLowerCase()}…
            </p>
            {/* What's being replaced stays on screen, so the row keeps its
                height and the card doesn't jump under the cursor. Copy only:
                a media row's `current` is asset ids, not something to read. */}
            {change.kind !== "media" && <p className="break-words text-slate">{change.current || "(empty)"}</p>}
          </div>
        ) : unchanged ? (
          <div className="space-y-1 text-[12.5px]">
            <p className="break-words text-slate">{change.current || "(empty)"}</p>
            <p className="text-[11px] text-slate">{UNCHANGED_NOTES[change.reason] || UNCHANGED_NOTES.same_as_current}</p>
          </div>
        ) : change.kind === "media" ? (
          <ProposalImagePreview change={change} onEditCard={onEditImage} disabled={disabled} />
        ) : (
          <CompareColumns
            current={<p className="break-words text-[13px] leading-relaxed text-ink">{change.current || "(empty)"}</p>}
            next={<p className="break-words text-[13px] leading-relaxed text-ink">{change.proposed}</p>}
          />
        )}
      </div>
    </Wrapper>
  );
}

/**
 * The brand check: a plum box with a cream tick, the same one the Regenerate picker draws. The
 * native input stays (visually hidden) so the row's <label> toggles it and keyboards reach it.
 */
function CheckMark({ checked, disabled, onChange }) {
  return (
    <span className="relative inline-flex shrink-0">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`grid h-[18px] w-[18px] place-items-center rounded-[5px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-plum/60 peer-disabled:opacity-50 ${
          checked ? "border-plum bg-plum text-on-plum" : "border-silver bg-raised"
        }`}
      >
        {checked && <CheckIcon className="h-3.5 w-3.5" />}
      </span>
    </span>
  );
}

/**
  * Rerun just this part. A button inside a label, so the click stops here.
  *
  * `toChat` rows don't rerun on click, they hand the ask to the composer — so
  * the label has to say that, or the picture appearing to do nothing reads as a
  * broken button.
  */
function RedraftButton({ onClick, disabled, spinning, toChat = false, spent = false, blocked = false }) {
  const label = spent
    ? "Already asked. Blot is on it in the chat below"
    : blocked
      ? toChat
        ? "Finishing the other redraft first"
        : "Redraw in progress. You can redraft this on the new card"
      : toChat
        ? "Redraw this in chat"
        : "Redraft just this part";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick?.();
      }}
      disabled={disabled || spent || blocked}
      title={label}
      aria-label={label}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate transition-colors hover:bg-plum/10 hover:text-plum disabled:cursor-not-allowed disabled:opacity-40"
    >
      <ArrowPathIcon className={`h-4 w-4 ${spinning ? "animate-spin" : ""}`} />
    </button>
  );
}
