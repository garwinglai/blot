// Step title, optionally highlighting `titleAccent` (a substring of the title)
// in the section's plum accent so a key phrase pops.
export default function StepTitle({ step }) {
  const cls = "text-2xl md:text-3xl font-bold tracking-tight text-ink";
  const { title, titleAccent } = step;
  if (!titleAccent || !title.includes(titleAccent)) {
    return <h3 className={cls}>{title}</h3>;
  }
  const [before, after] = title.split(titleAccent);
  return (
    <h3 className={cls}>
      {before}
      <span className="text-plum">{titleAccent}</span>
      {after}
    </h3>
  );
}
