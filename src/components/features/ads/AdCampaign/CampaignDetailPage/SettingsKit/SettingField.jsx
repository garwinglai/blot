"use client";

import InfoTip from "./InfoTip";

/**
 * One setting: its label, and the control that edits it. Nothing else.
 *
 * ⚠️ THE LABEL IS QUIETER THAN THE ANSWER. Both were `ink`, so a section of
 * eight settings put sixteen full-strength things on screen and the eye had
 * nowhere to land — the complaint "everything is fighting for attention" is
 * exactly that. The label names the row; the VALUE is what someone is here to
 * read, and it is now the only full-strength text in it.
 *
 * ⚠️ NO PROSE ON THE PAGE. Every field used to carry a line of help and often a
 * second line of Blot's reasoning, so four settings filled a screen and the
 * controls were the smallest thing on it. `info` puts that writing behind an "i"
 * beside the label, and the drawer that edits the field carries the longer
 * version next to the options themselves — which is where it is actually useful,
 * because that is the moment someone is choosing.
 *
 * ⚠️ `needed` IS APRICOT, THE SAME APRICOT AS THE TREE'S "!" MARKER. Someone
 * lands on a page because a row in the tree was flagged, and the thing they are
 * hunting for has to be the same colour when they get here or they have to read
 * the whole form to find it.
 *
 * ⚠️ `needed` MARKS A FIELD THE DRAFT CANNOT LAUNCH WITHOUT, AND ONLY THAT. It
 * comes from lib/ads/plan/completeness, the same read the nav tree's ⚠ and the
 * launch gate use. Flagging anything else — a field Blot merely left at a
 * default — would train the owner to ignore the mark, and then it stops working
 * for the ones that matter.
 */
export function NeedsInput() {
  return (
    <span className="shrink-0 rounded-full bg-apricot/25 px-2 py-0.5 text-[11px] font-semibold text-apricot-deep ring-1 ring-apricot-deep/25">
      Needs your input
    </span>
  );
}

/**
 * ⚠️ THE LABEL SITS BESIDE THE VALUE ONCE THERE IS ROOM, AND THAT IS A WIDTH
 * FIX, NOT A STYLE ONE. Stacked, every control stretched to whatever the pane
 * gave it — a field holding the word "Website" was a 950px box — and a column of
 * full-width boxes reads as "a lot going on" even when there are four of them.
 * Beside the label, the control is sized for a VALUE (22rem) and the page is
 * about half as tall.
 *
 * ⚠️ MEASURED ON `/form`, NOT ON THE PANE. The ads tab splits its pane into
 * columns and uses this same field inside one of them, so a pane-width query
 * would fire on a 400px column and squeeze 13rem of label into it. Only a
 * surface that declares `@container/form` — the campaign and ad set settings —
 * opts in; everything else stays stacked, which is also the narrow layout.
 *
 * ⚠️ 500px IS MEASURED, NOT GUESSED. The first attempt fired at 620px and never
 * ran: a panel opened to 60% gives this column about 597px, so the whole change
 * was dead on the only width anyone actually uses. 11rem + 20rem + the gap fits
 * in 500.
 *
 * ⚠️ `action` IS A THIRD COLUMN, NOT A NEIGHBOUR OF THE VALUE. "Edit on
 * campaign" used to sit inside the 20rem value cell, so it ate about a third of
 * it and truncated the thing it was pointing at — "$50.00 daily, from the
 * camp…" — while the pane had hundreds of free pixels to its right. A link
 * away from this page is not part of the answer, so it gets its own track and
 * the value keeps all 20rem.
 */
/**
 * ⚠️ `lock` IS FOR A FIELD META WILL NOT TAKE BACK, AND IT SAYS SO IN THE FIELD'S OWN NOTE.
 * On a live campaign half this form is fixed at creation — the objective, the conversion
 * event, the attribution window — and the control has to stop being a control. That part is
 * the section's job (it passes `disabled` and the row loses its chevron, which is the whole
 * affordance). This part is the SENTENCE: "you cannot change this" with no "and here is what
 * to do instead" is the kind of dead end that sends someone to Ads Manager to find out.
 *
 * It leads the note rather than trailing it, because it is the thing that is different about
 * this page, and it never shows on a draft — nothing is locked before launch.
 */
export default function SettingField({ label, htmlFor, info, needed = false, lock = null, action = null, children }) {
  const note = lock && info ? (
    <>
      <span className="block text-ink/85">{lock}</span>
      <span className="mt-1.5 block">{info}</span>
    </>
  ) : (lock || info);
  return (
    <div className="min-w-0 @min-[500px]/form:grid @min-[500px]/form:grid-cols-[11rem_minmax(0,20rem)_auto] @min-[500px]/form:items-start @min-[500px]/form:gap-x-5">
      <div className="mb-1.5 flex items-baseline justify-between gap-3 @min-[500px]/form:mb-0 @min-[500px]/form:flex-col @min-[500px]/form:items-start @min-[500px]/form:gap-1.5 @min-[500px]/form:pt-2">
        {label && (
          <label
            htmlFor={htmlFor}
            /* ⚠️ THE HOOK EXISTS SO THE PARITY TESTS STOP READING CLASS NAMES.
                 They used to find every field by matching the label's exact
                 class string, so changing the label's COLOUR failed three tests
                 that care about which fields render and in what order. */
            data-field-label
            className="flex items-center gap-1.5 text-[13px] font-medium leading-tight text-slate"
          >
            {label}
            {note && <InfoTip label={label}>{note}</InfoTip>}
          </label>
        )}
        {needed && <NeedsInput />}
      </div>
      {/* ⚠️ A RING, NOT A BORDER SWAP. Every control paints its own border, and
          overriding each one would mean teaching six components about a state
          none of them own. A ring sits outside the box, so one wrapper marks a
          select, a money input and a read-only value alike. */}
      <div className={needed ? "rounded-lg ring-2 ring-apricot-deep/60" : undefined}>
        {children}
      </div>
      {/* Stacked, it follows the value; beside it, `pt-2` puts it on the value's
          own line rather than the top of the cell. */}
      {action && (
        <div className="mt-1 px-3 @min-[500px]/form:mt-0 @min-[500px]/form:px-0 @min-[500px]/form:pt-2">
          {action}
        </div>
      )}
    </div>
  );
}
