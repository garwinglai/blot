"use client";

// Sticky left rail inside the Meta's Data tab. A page switcher (replaces the
// content), styled exactly like the Setup tab's structure rail — same row
// height, radius and plum selection — so the two left menus in the campaign
// panel read as one system. No "On this page" heading: it switches pages, it
// does not jump within one.
export default function CampaignSubNav({ views, active, onChange, width = "w-28" }) {
  return (
    <nav aria-label="Campaign sections" className={`sticky top-6 self-start shrink-0 ${width}`}>
      <ul className="space-y-0.5">
        {views.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => onChange(id)}
              aria-current={active === id ? "page" : undefined}
              className={`w-full truncate rounded-md px-2 py-1.5 text-left text-[12px] transition-colors ${
                active === id ? "bg-plum/10 font-medium text-plum" : "text-ink hover:bg-slate/5"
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
