"use client";

import { SIZE_BANDS, IG_STATES, YES_NO } from "./filterProspects";

/**
 * A filter control under each column title.
 *
 * Bare <select>/<input> rather than the styled primitives: nine controls packed
 * into a table header need to be small and quiet, and a full-size Input here
 * doubles the header height and pushes the first business below the fold.
 */
const CTRL =
  "w-full bg-transparent border border-slate/25 rounded text-xs text-ink px-1.5 py-1 " +
  "focus:outline-none focus:border-plum";

const Select = ({ value, onChange, options }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} className={CTRL}>
    {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
  </select>
);

export default function FilterRow({ filters, onChange }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value });

  return (
    <tr className="border-b border-slate/20">
      <td className="px-3 pb-2" />
      <td className="px-3 pb-2">
        <input
          value={filters.page_name}
          onChange={(e) => set("page_name")(e.target.value)}
          placeholder="Name or category"
          className={CTRL}
        />
      </td>
      <td className="px-3 pb-2">
        <Select value={filters.page_likes} onChange={set("page_likes")} options={SIZE_BANDS} />
      </td>
      <td className="px-3 pb-2" />
      <td className="px-3 pb-2">
        <Select value={filters.instagram_handle} onChange={set("instagram_handle")} options={IG_STATES} />
      </td>
      {["tiktok_handle", "linkedin_slug",
        "contacted", "contacted_linkedin", "contacted_instagram", "contacted_tiktok",
        "replied"].map((k) => (
        <td key={k} className="px-3 pb-2">
          <Select value={filters[k]} onChange={set(k)} options={YES_NO} />
        </td>
      ))}
    </tr>
  );
}
