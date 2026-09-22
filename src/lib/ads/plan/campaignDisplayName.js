/**
 * A campaign's machine name, shortened to the part a human scans for.
 *
 * Blot builds names to a convention — `Objective | Product [by Blot]`, with the
 * audience and date appended — which is right in Ads Manager and wrong everywhere a
 * person reads one line. "Blot | Leads | Prospecting | 2026-08" in an email subject
 * looks like a log line, and the two segments that actually place the campaign are
 * the first two.
 *
 * ⚠️ ONE DEFINITION, because the notification list and the email subject show the
 * same campaign and must call it the same thing. This was the notification list's
 * private helper until the activation email needed it too.
 */
export function tidyCampaignName(name) {
  const parts = String(name ?? "")
    .split(" | ")
    .map((s) => s.trim())
    .filter(Boolean);
  // A name with no separators is already human — leave it exactly as it is.
  if (parts.length <= 1) return String(name ?? "").trim();
  return parts.slice(0, 2).join(" · ");
}
