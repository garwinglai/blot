"use client";

/**
 * The two controls a setting still edits in place: a switch for on/off, and a
 * read-only value for a field another page owns (the campaign's budget, its
 * schedule).
 *
 * ⚠️ FOUR MORE LIVED HERE AND NOTHING IMPORTED THEM. InlineSelect, PickerValue,
 * ChoiceCards and InlineCheckboxes were written for a version of these pages
 * that edited with native selects and radio cards; every field moved to the
 * drawer (see DrawerField) and they were left behind, 100 lines of kit that any
 * future field might have been built on by mistake. Everything that is a choice
 * is a drawer now.
 */

export function InlineToggle({ id, label, checked, onChange, disabled = false }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-[13.5px] text-ink">{label}</label>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-[22px] w-10 shrink-0 rounded-full border transition-colors ${
          checked ? "border-plum bg-plum" : "border-silver bg-slate/15"
        } ${disabled ? "opacity-60" : "cursor-pointer"}`}
      >
        <span
          className={`absolute top-[2px] h-4 w-4 rounded-full bg-card transition-[left] ${
            checked ? "left-[18px]" : "left-[2px] border border-silver"
          }`}
        />
      </button>
    </div>
  );
}

/**
 * A field another page owns. Shown, never editable here, with the way back.
 *
 * ⚠️ NO BOX. It used to sit in the same rounded, filled shape as the controls
 * beside it, so a row nobody can edit here looked exactly like a row they can.
 * The padding stays so the value still lines up with the rows above and below.
 *
 * ⚠️ THE WAY BACK IS NOT ITS BUSINESS. It used to take an `action` and stand it
 * beside the value, which meant "Edit on campaign" was competing for the same
 * 20rem the value had — and winning. SettingField gives a link its own column
 * now (see `action` there), so this holds one thing: the value.
 */
export function ReadOnlyValue({ children }) {
  return (
    <div className="px-3 py-2 text-[13.5px] text-ink">
      <span className="block truncate">{children}</span>
    </div>
  );
}
