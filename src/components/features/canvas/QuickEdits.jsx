"use client";

// One-tap edits the prompt box can't do as well. Background removal runs its
// own cutout model, and a reshape lays the same picture out again at an ad
// ratio. Every ratio here must be one the model renders natively (see reframe).
const RESHAPES = [
  { label: "Make it 1:1", value: 1 },
  { label: "Make it 4:5", value: 4 / 5 },
  { label: "Make it 9:16", value: 9 / 16 },
];

const chip = "px-2.5 py-1 text-[12px] rounded-full border border-slate/20 text-ink hover:border-plum hover:text-plum transition-colors disabled:opacity-40 disabled:hover:border-slate/20 disabled:hover:text-ink";

export default function QuickEdits({ disabled, onAction, onReshape }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={chip} disabled={disabled} onClick={() => onAction("remove_bg", "Remove background")}>Remove background</button>
      {RESHAPES.map((r) => (
        <button key={r.label} type="button" className={chip} disabled={disabled} onClick={() => onReshape(r.value, r.label)}>{r.label}</button>
      ))}
    </div>
  );
}
