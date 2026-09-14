"use client";

/**
 * One social column: a real profile link, or a search fallback.
 *
 * ⚠️ The fallback is a search, never a guessed profile. Guessed handles are
 * usually wrong and link to a real but unrelated account.
 *
 * Three states: a handle, "none found" (their site lists no account), and
 * "search" (not looked up yet).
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
