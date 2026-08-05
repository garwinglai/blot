// The core teaching primitive: a good-vs-weak prompt side by side. Sage for the
// prompt to copy, apricot for the one to avoid — both are real theme tokens, so
// this reads correctly in dark mode too. The contrast is the lesson.

function PromptBox({ tone, heading, children }) {
  const accent = tone === "good" ? "text-sage" : "text-apricot-deep";
  const dot = tone === "good" ? "bg-sage" : "bg-apricot-deep";
  return (
    <div className="rounded-lg border border-slate/20 bg-card p-3">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className={`w-1 h-1 rounded-full ${dot}`} />
        <span className={`text-[10px] font-medium uppercase tracking-wide ${accent}`}>
          {heading}
        </span>
      </div>
      <p className="text-[13.5px] text-ink leading-relaxed">{children}</p>
    </div>
  );
}

export function PromptCard({ good, weak }) {
  return (
    // Side by side only when the panel is actually wide enough — the docs live
    // in a user-resizable panel, so this queries the container, not the viewport.
    <div className="grid gap-3 @lg:grid-cols-2">
      <PromptBox tone="good" heading="Try this">
        {good}
      </PromptBox>
      <PromptBox tone="weak" heading="Not this">
        {weak}
      </PromptBox>
    </div>
  );
}
