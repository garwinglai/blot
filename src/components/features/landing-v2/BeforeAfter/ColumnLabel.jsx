// The "Without Blot" / "With Blot" heading over each column.
//
// These are the second most important words in the section after the title, and
// they were being set as 12px slate eyebrows — the same treatment as a caption,
// which is why the two halves read as one long page instead of two sides of an
// argument. Ink, semibold, and a rule that runs to the edge of the column so the
// eye can see where each side starts and stops.
//
// The rule is what does most of the work. It gives each column a visible top
// edge, which is also what makes the misalignment between the two halves
// impossible to miss if it ever comes back.
export default function ColumnLabel({ children, tone = "muted" }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-ink/15 pb-2.5">
      {/* A single dot carries which side you are on without a second word. Plum
          for Blot's side, because plum is the page's one brand accent; a flat
          slate dot for the side without it. */}
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${
          tone === "brand" ? "bg-plum" : "bg-slate/40"
        }`}
      />
      <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">
        {children}
      </p>
    </div>
  );
}
