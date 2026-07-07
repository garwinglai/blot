// Shared building blocks for every guide. Keeping the vocabulary small (title,
// section, steps, callout) is what keeps the docs consistent and slop-free —
// guides compose these instead of inventing their own markup.

export function Guide({ title, intro, children }) {
  return (
    <article className="max-w-2xl pb-24">
      <h1 className="text-2xl font-semibold text-ink">{title}</h1>
      {intro && <p className="text-base text-slate mt-2 leading-relaxed">{intro}</p>}
      <div className="mt-8 space-y-10">{children}</div>
    </article>
  );
}

export function GuideSection({ title, children }) {
  return (
    <section>
      {title && <h2 className="text-lg font-medium text-ink mb-3">{title}</h2>}
      <div className="space-y-3 text-base text-slate leading-relaxed">{children}</div>
    </section>
  );
}

export function Steps({ items }) {
  return (
    <ol className="space-y-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="shrink-0 w-6 h-6 rounded-full bg-ink/5 text-ink text-sm font-medium flex items-center justify-center">
            {i + 1}
          </span>
          <span className="text-base text-slate leading-relaxed pt-0.5">{item}</span>
        </li>
      ))}
    </ol>
  );
}

// A single takeaway worth pulling out of the body. Apricot edge, no icon.
export function Callout({ children }) {
  return (
    <div className="border-l-2 border-apricot pl-4 py-1 text-base text-slate leading-relaxed">
      {children}
    </div>
  );
}
