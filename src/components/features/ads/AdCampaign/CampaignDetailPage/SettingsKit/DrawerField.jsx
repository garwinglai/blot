"use client";

import { useState } from "react";
import SettingsDrawer from "./SettingsDrawer";

/**
 * The control every editable setting wears: the current value and a chevron.
 *
 * ⚠️ IT IS A ROW, NOT A BOX, AND THAT IS THE WHOLE POINT. Ten settings each
 * wearing a filled, outlined input made a page of decisions Blot had ALREADY
 * MADE look like a form somebody had to fill in — "scary", in the owner's word,
 * because every row looked like work outstanding. A value with a chevron reads
 * as a record you can change. The surface arrives on hover and focus, so the
 * affordance is still there the moment you reach for it.
 *
 * ⚠️ A BOX NOW MEANS SOMETHING: you type here. MoneyInput keeps its border
 * because a text field has to look like a target for a caret; everything picked
 * from a list is a row. And the only OTHER outlined thing on an unfinished page
 * is the apricot ring on a field that genuinely needs input (see SettingField),
 * which is how a page with one thing outstanding now shows exactly one outline.
 *
 * ⚠️ BUT AN EDITABLE ROW WEARS A SURFACE AT REST. Hover-only meant a live
 * campaign's locked objective and its editable budget looked identical until
 * someone moused over each one to find out. The card fill (a step lighter than
 * the paper panel) and the plum chevron say "you can change this" without a
 * hover; a locked or read-only value stays bare text on the panel. The edge is
 * a hairline at low strength so it reads as a pressable row, not a form input.
 */
const ROW = "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors";

export default function DrawerField({ value, onOpen, disabled = false, id }) {
  if (disabled || !onOpen) {
    return (
      <div className={`${ROW} border border-transparent text-slate`}>
        <span className="min-w-0 truncate">{value}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      id={id}
      onClick={onOpen}
      className={`group/row cursor-pointer border border-hairline/60 bg-card text-left text-ink hover:border-plum/50 focus:outline-none focus-visible:border-plum/50 focus-visible:ring-2 focus-visible:ring-plum/30 ${ROW}`}
    >
      <span className="min-w-0 truncate">{value}</span>
      <svg
        width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        className="shrink-0 text-plum/70 transition-colors group-hover/row:text-plum"
      >
        <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/**
 * A box you can tick. Only ever drawn for a multi-select.
 *
 * ⚠️ IT IS DRAWN EMPTY, NOT OMITTED, AND THAT IS THE WHOLE FIX. A single-select marks the
 * chosen row with a check that appears on it and nowhere else — which, on a list where
 * SEVERAL rows may be chosen, reads exactly like a list where one already is. Nothing on
 * screen said a second tap would add rather than replace, so an owner declaring both Credit
 * and Employment had no reason to believe the first pick survived. An empty box on every row
 * says "these are independent" before anyone touches one.
 */
function CheckBox({ checked, disabled }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
        disabled ? "border-hairline bg-transparent"
          : checked ? "border-plum bg-plum" : "border-slate/45 bg-paper"
      }`}
    >
      {checked && (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" className="text-on-plum">
          <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/**
 * The options themselves, stacked, each with the sentence that says what
 * choosing it actually does.
 *
 * ⚠️ THE DESCRIPTION LIVES HERE, NOT UNDER THE FIELD. A native select could only
 * ever show six bare words, so the page had to explain the choice in advance to
 * everyone, whether or not they were making it. Here the explanation arrives at
 * the moment of the decision, which is the only moment it helps.
 *
 * ⚠️ A MULTI-SELECT IS A DIFFERENT CONTROL, NOT THE SAME ONE WITH A DIFFERENT HANDLER. It
 * wears checkboxes, and it tells the screen reader it is a checkbox — `aria-pressed` on a row
 * that toggles alongside its neighbours announces a button that stays down, which is not what
 * is happening.
 */
export function OptionList({ value, values, options, onSelect, multiple = false }) {
  const selected = multiple ? new Set(values || []) : null;
  return (
    <div className="space-y-2">
      {options.map((o) => {
        const on = multiple ? selected.has(o.value) : value === o.value;
        // ⚠️ AN UNBUILT OPTION IS SHOWN, NOT HIDDEN, AND IT IS A REAL <button
        // disabled>. Hiding it leaves someone hunting for a format they know Meta
        // has; a div styled to look dim would still take the click and do
        // nothing. Disabled says it once, to the mouse and the screen reader.
        const off = Boolean(o.disabled);
        return (
          <button
            key={o.value}
            type="button"
            disabled={off}
            onClick={() => !off && onSelect(o.value)}
            role={multiple ? "checkbox" : undefined}
            aria-checked={multiple ? on : undefined}
            aria-pressed={multiple ? undefined : on}
            className={`block w-full rounded-lg border px-4 py-3 text-left transition-colors ${
              off ? "cursor-not-allowed border-hairline/60 bg-card/50"
                : on ? "border-plum bg-plum/8" : "border-hairline bg-card hover:border-plum/50"
            }`}
          >
            <span className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                {multiple && <CheckBox checked={on} disabled={off} />}
                <span className={`text-[14px] font-medium ${off ? "text-slate" : "text-ink"}`}>{o.label}</span>
              </span>
              {o.badge ? (
                <span className="shrink-0 rounded-full bg-slate/12 px-2 py-0.5 text-[11px] font-medium text-slate">
                  {o.badge}
                </span>
              ) : (!multiple && on) && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-plum">
                  <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            {o.description && (
              /* Indented past the box so the sentence hangs under its own label rather than
                 under the column of checkboxes. 16px box + the 10px gap. */
              <span className={`mt-1 block max-w-[52ch] text-[12.5px] leading-relaxed ${multiple ? "pl-[26px]" : ""} ${off ? "text-slate/70" : "text-slate"}`}>
                {o.description}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A setting whose whole editor is "pick from this list" — which is most of them.
 * Owns its own open state so a page composes it as one line.
 *
 * Picking closes the drawer, because the save is optimistic and already visible
 * behind it. A multi-select stays open and closes on Done, since there is no
 * single moment that ends the choice.
 */
export function SelectDrawer({
  id, title, description, value, values, options, onChange, disabled = false, multiple = false, display,
}) {
  const [open, setOpen] = useState(false);
  const shown = display
    ?? (multiple
      ? (values?.length ? options.filter((o) => values.includes(o.value)).map((o) => o.label).join(", ") : "None")
      : options.find((o) => o.value === value)?.label || "Not set");

  const pick = (next) => {
    if (options.find((o) => o.value === next)?.disabled) return;
    if (!multiple) {
      onChange(next);
      setOpen(false);
      return;
    }
    const set = new Set(values || []);
    if (set.has(next)) set.delete(next); else set.add(next);
    onChange(options.map((o) => o.value).filter((v) => set.has(v)));
  };

  return (
    <>
      <DrawerField id={id} value={shown} disabled={disabled} onOpen={() => setOpen(true)} />
      <SettingsDrawer
        isOpen={open}
        onClose={() => setOpen(false)}
        title={title}
        description={description}
        onSave={multiple ? () => setOpen(false) : null}
        saveLabel="Done"
      >
        {/* ⚠️ SAID IN WORDS AS WELL AS IN BOXES. The checkboxes carry it for anyone who reads
            controls; the count carries it for anyone who taps one and looks for confirmation
            that the LAST pick is still there. Both are cheap and the failure they prevent —
            declaring one category and losing another — costs an ad account. */}
        {multiple && (
          <p className="mb-2.5 text-[12px] font-medium text-slate">
            Select all that apply{values?.length ? ` · ${values.length} selected` : ""}
          </p>
        )}
        <OptionList value={value} values={values} options={options} onSelect={pick} multiple={multiple} />
      </SettingsDrawer>
    </>
  );
}
