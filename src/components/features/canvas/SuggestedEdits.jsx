"use client";

// A pill is either a prompt preset (fills the edit box) or a direct action
// (runs a dedicated op now — e.g. "Remove background" → birefnet cutout).
const PILLS = [
  { label: "Remove background", action: "remove_bg" },
  { label: "Make brighter" },
  { label: "Fix lighting" },
  { label: "Change color" },
  { label: "Resize image to 4:5" },
];

/**
 * A small row of quick-edit pills under the AI edit box. Prompt pills fill the
 * textarea; action pills run an op directly. No text-generation presets.
 */
export default function SuggestedEdits({ disabled, onPrompt, onAction }) {
  const handle = (pill) => (pill.action ? onAction(pill.action) : onPrompt(pill.label));

  return (
    <div className="pt-1">
      <p className="text-[11px] text-slate/60 mb-1">Quick edits</p>
      <div className="flex flex-wrap gap-1">
        {PILLS.map((pill) => (
          <button
            key={pill.label}
            type="button"
            onClick={() => handle(pill)}
            disabled={disabled}
            className="px-2 py-1 text-[11px] text-slate bg-slate/10 hover:bg-slate/20 rounded-md transition-colors disabled:opacity-50"
          >
            {pill.label}
          </button>
        ))}
      </div>
    </div>
  );
}
