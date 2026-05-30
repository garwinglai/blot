"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";

const AudienceDefault = dynamic(() => import("./AudienceDefault"), {
  loading: () => <div className="py-6 text-slate text-sm">Loading…</div>,
});
const PixelDefault = dynamic(() => import("./PixelDefault"), {
  loading: () => <div className="py-6 text-slate text-sm">Loading…</div>,
});
const AdRegionDefault = dynamic(() => import("./AdRegionDefault"), {
  loading: () => <div className="py-6 text-slate text-sm">Loading…</div>,
});

const SECTIONS = [
  { id: "audience",   label: "Audience" },
  { id: "pixel",      label: "Pixel" },
  { id: "ad_region",  label: "Region" },
];

/**
 * Settings → Defaults.
 *
 * Single place to read and edit account-level campaign defaults. Each
 * sub-section reads/writes the same JSONB the strategist intake "Save as
 * default" checkbox writes to (business_profiles.campaign_defaults), so
 * defaults set here are honored by every future ad-creation flow.
 *
 * Section selection is controlled by the parent (Settings page or Panel)
 * via initialSection + onSectionChange so the surrounding context can sync
 * the choice to URL or panel state.
 */
export default function DefaultsSection({
  initialSection = "audience",
  onSectionChange,
  onSwitchTab,
}) {
  const [section, setSection] = useState(initialSection);

  // Stay in sync when the parent re-mounts with a different section
  // (e.g. user clicked a panel link that deep-links to a specific tab).
  useEffect(() => {
    if (initialSection && initialSection !== section) {
      setSection(initialSection);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSection]);

  const switchSection = (next) => {
    setSection(next);
    onSectionChange?.(next);
  };

  return (
    <div>
      <SubNav active={section} onSelect={switchSection} />

      <div>
        {section === "audience"  && <AudienceDefault onSwitchTab={onSwitchTab} />}
        {section === "pixel"     && <PixelDefault onSwitchTab={onSwitchTab} />}
        {section === "ad_region" && <AdRegionDefault />}
      </div>
    </div>
  );
}

function SubNav({ active, onSelect }) {
  return (
    <div className="mb-6 flex items-center gap-1 border-b border-slate/15 -mx-1 px-1 overflow-x-auto">
      {SECTIONS.map((s) => {
        const isActive = s.id === active;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelect(s.id)}
            className={`relative px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap
              ${isActive ? "text-ink" : "text-ink/55 hover:text-ink/80"}`}
          >
            {s.label}
            {isActive && (
              <span className="absolute left-2 right-2 -bottom-px h-[2px] bg-coal rounded-full" />
            )}
          </button>
        );
      })}
    </div>
  );
}
