/**
 * The card: the summary as its title, the changes as one list, then whatever comes after
 * (the notes and the buttons, or where it landed). Same plum family as the chat's tabs and
 * working checklist, so it reads as part of the conversation rather than a form dropped in.
 * Shared by the plan-edit card and the goal card, so the two look like one family.
 */
export function Shell({ children, summary, tone = "plum", after = null }) {
  const surface = tone === "apricot" ? "border-apricot/35 bg-apricot/[0.06]" : "border-plum/20 bg-plum/[0.04]";
  return (
    <div className={`mt-3 rounded-xl border ${surface} px-4 pb-3 pt-3.5`}>
      <p className="text-[14px] font-semibold leading-snug text-ink">{summary || "A change to your plan"}</p>
      <div className="mt-1 divide-y divide-ink/[0.07]">{children}</div>
      {after}
    </div>
  );
}

export function Status({ text, muted = false }) {
  return <p className={`mt-1.5 text-[12px] font-medium ${muted ? "text-slate" : "text-plum"}`}>{text}</p>;
}
