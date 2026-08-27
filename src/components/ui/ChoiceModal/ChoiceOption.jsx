"use client";

// One row in ChoiceModal's left column. A radio, a label, and an optional
// leading visual (a product thumbnail, an objective icon) — nothing else. The
// explanation lives in the right column, which is the whole point of the
// two-column shape: the list stays scannable however long the reasons get.
export default function ChoiceOption({ option, selected, onSelect, disabled }) {
  const { label, sublabel, media, icon: Icon } = option;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      role="radio"
      aria-checked={selected}
      className={`w-full flex items-center gap-3 text-left px-3 py-2.5 rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        selected ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
      }`}
    >
      <span
        className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
          selected ? "border-plum" : "border-slate/30"
        }`}
        aria-hidden="true"
      >
        {selected && <span className="w-2 h-2 rounded-full bg-plum" />}
      </span>
      {media ? (
        <img src={media} alt="" className="w-9 h-9 rounded-md object-cover bg-slate/10 shrink-0" />
      ) : Icon ? (
        <span className="w-9 h-9 rounded-md bg-slate/10 shrink-0 flex items-center justify-center">
          <Icon className="w-4 h-4 text-slate" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-ink truncate">{label}</span>
        {sublabel && <span className="block text-[12px] text-slate truncate">{sublabel}</span>}
      </span>
    </button>
  );
}
