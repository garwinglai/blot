import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

/**
 * The rail's rows, as data.
 *
 * ⚠️ IT EXISTS SO THE TUTORIAL CAN CHECK ITSELF AGAINST THE REAL MENU. The
 * walkthrough prints "Next up: Creatives" headings, and the whole point of that
 * word is that the owner is about to go looking for it in the rail on the left.
 * A test used to validate those headings against a bulleted list of the menu
 * inside the tutorial copy, which worked right up until that list was removed as
 * redundant — at which point the headings were validated against nothing.
 *
 * ⚠️ PURE, AND THAT IS WHY IT IS NOT IN AppRail. Icons are React and the rail is
 * a client component that pulls motion and heroicons, so a node test cannot
 * import it. Labels and ids are plain data and belong somewhere plain. AppRail
 * maps these to icons and owns everything about how they look.
 *
 * ⚠️ IT IS THE ROWS, NOT EVERY PANEL. Integrations and Settings live behind the
 * account menu at the foot of the rail, so they are deliberately absent: a
 * tutorial heading naming one would send the owner scanning a rail it is not in.
 */
export const RAIL_ROWS = [
  { id: "campaigns", label: "Campaigns" },
  { id: "assets", label: "Creatives" },
  ...(LANDING_PAGE_ENABLED ? [{ id: "landing", label: "Landing page" }] : []),
  { id: "products", label: "Products" },
  { id: "brandkit", label: "Brand" },
];

/** Just the names, for anything checking that a label names a real destination. */
export const RAIL_ROW_LABELS = RAIL_ROWS.map((r) => r.label);
