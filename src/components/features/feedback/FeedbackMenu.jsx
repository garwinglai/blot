"use client";

const OPTIONS = [
  {
    type: "note",
    label: "Leave a note",
    hint: "An idea, a request, anything on your mind.",
  },
  {
    type: "bug",
    label: "Report a bug",
    hint: "Something broke or looked wrong.",
  },
];

// Picker for the combined feedback button. Opens up-and-right off the dock,
// same as the notifications dropdown, then hands the chosen type to the modal.
export default function FeedbackMenu({ onSelect }) {
  return (
    <div className="absolute left-full ml-4 bottom-0 w-64 z-50 bg-paper border border-slate/20 rounded-xl shadow-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate/10 text-[11px] font-semibold uppercase tracking-wide text-slate/50">
        Feedback
      </div>
      {OPTIONS.map((option) => (
        <button
          key={option.type}
          type="button"
          onClick={() => onSelect(option.type)}
          className="w-full text-left px-4 py-3 hover:bg-slate/5 transition-colors border-b border-slate/10 last:border-b-0"
        >
          <div className="text-[13px] font-medium text-ink">{option.label}</div>
          <div className="text-[11px] text-slate mt-0.5">{option.hint}</div>
        </button>
      ))}
    </div>
  );
}
