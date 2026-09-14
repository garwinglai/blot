import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

/**
 * The rail's rows, as plain data. AppRail maps them to icons, and the tutorial
 * tests check its "Next up: Creatives" headings against the same list, so a
 * heading can never name a row the owner won't find.
 *
 * Kept free of React so a node test can import it. Settings and Integrations
 * live in the account menu, not the rail, so they are deliberately absent.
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
