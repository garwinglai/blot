/**
 * What to tell the owner after a website scrape.
 *
 * ⚠️ FIVE OUTCOMES, AND TWO OF THEM ARE INVISIBLE IN THE NUMBERS. "Nothing new" and
 * "found nothing" both come back as a count of zero and mean opposite things: one says
 * the list is already complete, the other says the crawl came up empty and they should
 * add a product by hand. Collapsing them is how somebody clicks four more times waiting
 * for a different answer.
 *
 * ⚠️ A MISSING WEBSITE IS THE ONE FAILURE WITH A FIX THE OWNER CAN ACT ON, so it names
 * where to go instead of asking them to try again into the same wall.
 *
 * Pure, and separate from the panel, so the wording is testable — this is the part that
 * silently rots when someone adds a sixth case.
 */

/**
 * @param {{ok: boolean, status?: number}} res — the fetch response
 * @param {{error?: string, count?: number, duplicates?: number}} data — the parsed body
 * @returns {{tone: "ok"|"warn"|"error", title: string, detail: string}}
 */
export function describeScrapeOutcome(res, data = {}) {
  if (!res?.ok) {
    if (data?.error === "no_site") {
      return {
        tone: "warn",
        title: "No website on file",
        detail: "Add your website in the brand kit, then try this again.",
      };
    }
    return {
      tone: "error",
      title: "Couldn't read your site",
      detail: "Something went wrong on our end. Try again in a moment.",
    };
  }

  const count = Number(data?.count) || 0;
  const duplicates = Number(data?.duplicates) || 0;

  if (count > 0) {
    return {
      tone: "ok",
      title: `Added ${count} product${count === 1 ? "" : "s"}`,
      // The skipped count is only mentioned when there is one. Reporting "0 skipped"
      // makes a clean result read like a partial failure.
      detail: duplicates > 0
        ? `${duplicates} ${duplicates === 1 ? "was" : "were"} already in your list, so ${duplicates === 1 ? "it was" : "they were"} skipped.`
        : "They're in the list below. Add a price and margin to each so Blot can size a budget.",
    };
  }

  if (duplicates > 0) {
    return {
      tone: "ok",
      title: "Nothing new to add",
      detail: "Everything Blot found on your site is already in your list.",
    };
  }

  return {
    tone: "warn",
    title: "No products found",
    detail: "Blot couldn't find product pages on your site. Add one manually instead.",
  };
}
