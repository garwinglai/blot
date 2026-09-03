"use client";

/**
 * One social column: a real profile link, or an honest fallback.
 *
 * ⚠️ THE FALLBACK IS A SEARCH, NEVER A GUESSED PROFILE. Deriving a handle from
 * the business name or its Facebook alias measured 1/10 correct, and each miss
 * was a live link to a real but wrong account — which nobody re-checks before
 * sending a DM. One extra click beats messaging a stranger.
 *
 * Three states, because they mean different things to whoever is working the
 * list: a handle (go), "none found" (we read their site, they have no account),
 * and "search" (we have not looked yet, so pressing Find socials would help).
 */
export default function SocialCell({ handle, label, href, searchHref, checked }) {
  if (handle) {
    return (
      <td className="px-3 py-2">
        <a href={href} target="_blank" rel="noopener noreferrer"
           className="text-plum hover:underline underline-offset-2">
          {label}
        </a>
      </td>
    );
  }
  return (
    <td className="px-3 py-2">
      <a
        href={searchHref}
        target="_blank"
        rel="noopener noreferrer"
        className="text-slate hover:text-ink hover:underline underline-offset-2"
        title={checked ? "Their website lists no account here" : "Not looked up yet — search instead"}
      >
        {checked ? "none found" : "search"}
      </a>
    </td>
  );
}
