"use client";

// Sticky left rail inside the Campaign tab. Visually mirrors CampaignTOC but
// behaves as a page switcher (replaces content) instead of an in-page anchor.
// Always visible — unlike the Overview TOC, this is the only navigation
// affordance for the sub-views.
export default function CampaignSubNav({ views, active, onChange, width = "w-20" }) {
  return (
    <nav
      aria-label="Campaign sections"
      className={`sticky top-6 self-start shrink-0 ${width} whitespace-nowrap`}
    >
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2">On this page</p>
      <ul className="space-y-0.5">
        {views.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => onChange(id)}
              aria-current={active === id ? "page" : undefined}
              className={`block w-full text-left text-[12px] py-1 pl-3 pr-4 border-l-2 transition-colors ${
                active === id
                  ? "border-ink/40 text-ink font-medium"
                  : "border-transparent text-slate/60 hover:text-ink hover:border-slate/20"
              }`}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
