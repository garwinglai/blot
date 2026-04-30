"use client";

/**
 * Shared section frame for the editorial Overview's bullet sections
 * (Since You Last Checked / Things to Watch / Wins). Same visual language,
 * different content. Hides itself entirely when bullets is empty — keeps
 * the page from rendering empty headings.
 */
export default function EditorialSection({ title, bullets, isLoading, skeletonRows = 3 }) {
  if (isLoading) {
    return (
      <section className="mt-10 first:mt-0">
        <SectionTitle>{title}</SectionTitle>
        <ul className="space-y-2">
          {Array.from({ length: skeletonRows }).map((_, i) => (
            <li key={i} className="h-4 bg-slate/8 rounded animate-pulse" style={{ width: `${65 + (i * 10) % 25}%` }} />
          ))}
        </ul>
      </section>
    );
  }

  if (!bullets || bullets.length === 0) return null;

  // "Nothing to report" patterns are quieter than real findings — render
  // as a muted aside (no bullet dot) so the eye skims past instead of
  // weighing it equal to actual signal.
  if (bullets.length === 1 && isNoNewsBullet(bullets[0])) {
    return (
      <section className="mt-10 first:mt-0">
        <SectionTitle>{title}</SectionTitle>
        <p className="text-[13px] text-slate/55 italic">{bullets[0]}</p>
      </section>
    );
  }

  return (
    <section className="mt-10 first:mt-0">
      <SectionTitle>{title}</SectionTitle>
      <ul className="space-y-2">
        {bullets.map((bullet, i) => (
          <li key={i} className="text-[14px] leading-relaxed text-ink flex items-start gap-2.5">
            <span className="w-1 h-1 rounded-full bg-slate/40 mt-2.5 shrink-0" aria-hidden="true" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const NO_NEWS_PATTERN =
  /^(no\b|nothing\b|none\b|all clear|no issues|no concerns|no changes|no actions|no flags|no wins|no recommendations|no significant|no notable|no material)/i;

function isNoNewsBullet(text) {
  return typeof text === "string" && NO_NEWS_PATTERN.test(text.trim());
}

export function SectionTitle({ children }) {
  return (
    <h2 className="text-[15px] font-semibold text-ink mb-3">
      {children}
    </h2>
  );
}
