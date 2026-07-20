// Renders `text` with `accent` (a substring) highlighted in the plum accent.
// Falls back to plain text when the accent isn't present.
export default function HighlightText({ text, accent }) {
  if (!accent || !text.includes(accent)) return text;
  const [before, after] = text.split(accent);
  return (
    <>
      {before}
      <span className="text-plum">{accent}</span>
      {after}
    </>
  );
}
