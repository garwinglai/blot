// Step title, optionally highlighting `titleAccent` (a substring — or array of
// substrings — of the title) in the section's plum accent so key phrases pop.
export default function StepTitle({ step }) {
  const cls = "text-2xl md:text-3xl font-bold tracking-tight text-ink";
  const { title, titleAccent } = step;
  const accents = Array.isArray(titleAccent)
    ? titleAccent
    : titleAccent
      ? [titleAccent]
      : [];
  if (!accents.length) return <h3 className={cls}>{title}</h3>;

  // Split on any accent phrase, keeping the delimiters so we can wrap them.
  const escaped = accents.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = title.split(new RegExp(`(${escaped.join("|")})`, "g"));
  return (
    <h3 className={cls}>
      {parts.map((part, i) =>
        accents.includes(part) ? (
          <span key={i} className="text-plum">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </h3>
  );
}
