"use client";

/**
 * The four outreach cells for one business.
 *
 * ⚠️ OPTIMISTIC, BUT RECONCILED. The tick flips instantly because ticking 1,000
 * boxes behind a round trip each is unusable, and the server's returned row then
 * overwrites the guess — so the coupling rules (ticking a channel also sets
 * Contacted) show up without the UI having to re-implement them.
 */

const FIELDS = ["contacted", "contacted_linkedin", "contacted_instagram", "contacted_tiktok", "replied"];
const LABEL = {
  contacted: "contacted",
  contacted_linkedin: "contacted on LinkedIn",
  contacted_instagram: "contacted on Instagram",
  contacted_tiktok: "contacted on TikTok",
  replied: "replied",
};

export default function ContactChecks({ row, onToggle, pending }) {
  return FIELDS.map((field) => (
    <td key={field} className="px-3 py-2 text-center">
      <input
        type="checkbox"
        checked={Boolean(row[field])}
        disabled={pending}
        onChange={(e) => onToggle(row.page_id, field, e.target.checked)}
        aria-label={`${row.page_name} ${LABEL[field]}`}
        className="w-4 h-4 accent-plum cursor-pointer disabled:opacity-40 disabled:cursor-wait"
      />
    </td>
  ));
}
