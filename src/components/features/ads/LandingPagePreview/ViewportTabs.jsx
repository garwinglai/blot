"use client";

const LABEL = { mobile: "Mobile", desktop: "Desktop" };
// Phone first. Nearly every click on a Meta ad is a phone click, so it is the view that decides
// whether the page works, and the one the owner should land on.
const ORDER = ["mobile", "desktop"];

/**
 * Which device the page is being shown as. Only rendered when Blot actually captured more than
 * one — a single tab is a label pretending to be a control.
 *
 * The count beside each label is what makes this worth clicking: it says up front that the desktop
 * view has two problems of its own, rather than hiding them behind a tab nobody presses.
 */
export default function ViewportTabs({ available, value, onChange, counts = {} }) {
  const tabs = ORDER.filter((k) => available.includes(k));
  if (tabs.length < 2) return null;

  return (
    <div className="inline-flex rounded-lg border border-slate/12 bg-coal/[0.02] p-0.5" role="tablist">
      {tabs.map((k) => {
        const on = k === value;
        const n = counts[k] || 0;
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(k)}
            className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
              on ? "bg-paper text-ink shadow-sm" : "text-ink/55 hover:text-ink"
            }`}
          >
            {LABEL[k]}
            {n > 0 && (
              <span className={`ml-1.5 tabular-nums ${on ? "text-plum" : "text-ink/40"}`}>{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
