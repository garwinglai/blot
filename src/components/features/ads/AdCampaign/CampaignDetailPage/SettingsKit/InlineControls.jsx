"use client";

/**
 * The controls a setting edits itself with, in place. No modal, because a modal
 * hides the page you are editing against and costs two clicks to open.
 *
 * Four shapes cover the ad set: a select for a closed list, a switch for on/off,
 * cards for a two-way choice that needs a sentence each, and a read-only value
 * for a field another page owns (the campaign's budget, its schedule).
 *
 * A picker that needs search or a map — region, custom audiences, interests,
 * languages, an hour grid — keeps its modal and is opened from PickerValue.
 */

const FIELD = "w-full rounded-lg border border-silver bg-card px-3 py-2 text-[13.5px] text-ink transition-colors";
const EDITABLE = "hover:border-plum/50 focus:outline-none focus:ring-2 focus:ring-plum/30 focus:border-plum";

/**
 * ⚠️ THE CHEVRON IS DRAWN, NOT THE BROWSER'S. A native select pins its own arrow
 * hard against the right edge and no amount of padding moves it, so the control
 * read as clipped next to every other field's 12px inset. `appearance-none` drops
 * it; the span below puts one back on the same inset as the text, and
 * `pointer-events-none` keeps the click going through to the select.
 */
export function InlineSelect({ id, value, options, onChange, disabled = false }) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} appearance-none pr-9 ${disabled ? "cursor-default text-slate" : `cursor-pointer ${EDITABLE}`}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <span
        aria-hidden
        className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${disabled ? "text-silver" : "text-slate"}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </div>
  );
}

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

export function ChoiceCards({ name, value, options, onChange, disabled = false }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <label
            key={o.value}
            className={`block rounded-lg border px-3 py-2.5 transition-colors ${
              on ? "border-plum bg-plum/8" : "border-silver bg-card"
            } ${disabled ? "opacity-70" : "cursor-pointer hover:border-plum/50"}`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={on}
              disabled={disabled}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            <span className="block text-[13.5px] font-medium text-ink">{o.label}</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-slate">{o.description}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * A short, closed list where more than one answer is allowed — special ad
 * categories being the one that matters. Rendered open rather than behind a
 * dropdown: there are four, and a declaration an owner cannot see they made is
 * the failure mode worth designing against.
 */
export function InlineCheckboxes({ name, values = [], options, onChange, disabled = false }) {
  const set = new Set(values);
  const toggle = (value) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    onChange(options.map((o) => o.value).filter((v) => next.has(v)));
  };
  return (
    <div className="space-y-1.5">
      {options.map((o) => (
        <label
          key={o.value}
          className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
            set.has(o.value) ? "border-plum bg-plum/8" : "border-silver bg-card"
          } ${disabled ? "opacity-70" : "cursor-pointer hover:border-plum/50"}`}
        >
          <input
            type="checkbox"
            name={name}
            checked={set.has(o.value)}
            disabled={disabled}
            onChange={() => toggle(o.value)}
            className="mt-0.5 shrink-0 rounded border-silver text-plum focus:ring-plum/40"
          />
          <span className="min-w-0">
            <span className="block text-[13.5px] text-ink">{o.label}</span>
            {o.description && <span className="mt-0.5 block text-[12px] leading-relaxed text-slate">{o.description}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

/** A field another page owns. Shown, never editable here, with the way back. */
export function ReadOnlyValue({ children, action = null }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-slate/8 px-3 py-2 text-[13.5px] text-ink">
      <span className="min-w-0 truncate">{children}</span>
      {action}
    </div>
  );
}

/** A value whose editor is a modal picker. Reads like the other controls. */
export function PickerValue({ value, onEdit, actionLabel = "Edit" }) {
  if (!onEdit) return <ReadOnlyValue>{value}</ReadOnlyValue>;
  return (
    <button
      type="button"
      onClick={onEdit}
      className={`flex items-center justify-between gap-3 text-left ${FIELD} ${EDITABLE} cursor-pointer`}
    >
      <span className="min-w-0 truncate">{value}</span>
      <span className="shrink-0 text-[12px] text-plum">{actionLabel}</span>
    </button>
  );
}
