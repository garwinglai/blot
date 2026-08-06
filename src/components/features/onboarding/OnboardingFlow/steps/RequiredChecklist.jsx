"use client";

function Row({ done, children }) {
  return (
    <li className="flex items-start gap-2">
      <span
        className={`mt-0.5 w-4 h-4 shrink-0 rounded-full flex items-center justify-center border ${
          done ? "bg-apricot border-apricot" : "bg-transparent border-silver"
        }`}
        aria-hidden
      >
        {done && (
          <svg viewBox="0 0 16 16" className="w-2.5 h-2.5 text-cream" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className={`text-[12px] leading-snug ${done ? "text-slate/55 line-through" : "text-ink/85"}`}>
        {children}
      </span>
    </li>
  );
}

function Card({ items, allDone, inline }) {
  return (
    <div className={`rounded-lg border border-silver/50 bg-paper/95 backdrop-blur px-4 py-3 ${inline ? "" : "shadow-sm"}`}>
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate/60 mb-2.5">
        {allDone ? "All set" : "Required"}
      </p>
      <ul className={inline ? "grid grid-cols-2 gap-x-3 gap-y-2" : "space-y-2"}>
        {items.map((i) => (
          <Row key={i.key} done={i.done}>{i.label}</Row>
        ))}
      </ul>
    </div>
  );
}

export default function RequiredChecklist({
  nameFilled,
  descriptionFilled,
  industryFilled,
  showIndustryConfirm,
  industryConfirmed,
  // Hidden when the review is in essentials-only mode — listing a field the
  // user can't see would leave an unticked box they have no way to satisfy.
  showDescription = true,
}) {
  const items = [
    { key: "name", label: "Business name", done: nameFilled },
    ...(showDescription ? [{ key: "description", label: "Description", done: descriptionFilled }] : []),
    { key: "industry", label: "Industry", done: industryFilled },
    ...(showIndustryConfirm ? [{ key: "confirm", label: "Confirm industry", done: industryConfirmed }] : []),
  ];
  const allDone = items.every((i) => i.done);

  return (
    <>
      {/* Mobile / tablet: inline card above the form so users see what's
          required before scrolling through fields. */}
      <div className="lg:hidden mb-6">
        <Card items={items} allDone={allDone} inline />
      </div>
      {/* Desktop: fixed left-rail card so it stays visible while the user
          edits and scrolls the long review form. */}
      <aside className="hidden lg:block fixed left-6 top-1/2 -translate-y-1/2 z-10 w-52">
        <Card items={items} allDone={allDone} />
      </aside>
    </>
  );
}
