"use client";

import ContactChecks from "./ContactChecks";
import SocialCell from "./SocialCell";
import {
  adLibraryUrl, instagramUrl, instagramSearchUrl,
  tiktokUrl, tiktokSearchUrl, linkedinUrl, linkedinSearchUrl,
} from "./prospectLinks";

/** One advertiser. Every link opens in a new tab so the worklist keeps its place. */
export default function ProspectRow({ row, index, onToggle, pending }) {
  // Whether we have READ their site yet. Distinguishes "they have no TikTok"
  // from "we never looked", which are different next actions.
  const read = Boolean(row.socials_checked_at);

  return (
    <tr className={`border-b border-slate/10 hover:bg-coal/5 ${row.contacted ? "opacity-55" : ""}`}>
      <td className="px-3 py-2 text-slate tabular-nums">{index}</td>

      <td className="px-3 py-2">
        <span className="text-ink">{row.page_name}</span>
        {row.category && <span className="block text-xs text-slate">{row.category}</span>}
      </td>

      <td className="px-3 py-2 text-right tabular-nums text-slate">
        {Number.isFinite(row.page_likes) ? row.page_likes.toLocaleString() : "—"}
      </td>

      <td className="px-3 py-2">
        <a href={adLibraryUrl(row.page_id)} target="_blank" rel="noopener noreferrer"
           className="text-plum hover:underline underline-offset-2">
          Their ads
        </a>
      </td>

      <SocialCell
        handle={row.instagram_handle}
        label={`@${row.instagram_handle}`}
        href={row.instagram_handle ? instagramUrl(row.instagram_handle) : null}
        searchHref={instagramSearchUrl(row.page_name)}
        checked={read || row.instagram_handle === ""}
      />
      <SocialCell
        handle={row.tiktok_handle}
        label={`@${row.tiktok_handle}`}
        href={row.tiktok_handle ? tiktokUrl(row.tiktok_handle) : null}
        searchHref={tiktokSearchUrl(row.page_name)}
        checked={read}
      />
      <SocialCell
        handle={row.linkedin_slug}
        // The slug carries its kind; show only the readable half.
        label={String(row.linkedin_slug || "").split("/")[1] || row.linkedin_slug}
        href={row.linkedin_slug ? linkedinUrl(row.linkedin_slug) : null}
        searchHref={linkedinSearchUrl(row.page_name)}
        checked={read}
      />

      <ContactChecks row={row} onToggle={onToggle} pending={pending} />
    </tr>
  );
}
