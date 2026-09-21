/**
 * What the back and forward buttons say they will do.
 *
 * ⚠️ IT NAMES THE DIFFERENCE, NOT THE DESTINATION. A trail step can be four
 * different kinds of move — another chat, another panel, another sub-view of the
 * panel you are on, or another search inside it — and "Back to Creatives" is
 * useless on three of them, because Creatives is where you already are. So this
 * takes the place being offered AND the place the owner is standing on, and
 * describes the first thing that actually changes between them.
 *
 * Kept out of the component so the wording is testable without a React tree.
 */

import { subjectKey } from "./panelTrail";

const PANEL_LABELS = {
  campaigns: "Campaigns",
  assets: "Creatives",
  research: "Competitor ads",
  products: "Products",
  brandkit: "Brand",
  landing: "Landing page",
  integrations: "Integrations",
  settings: "Settings",
  docs: "Guides",
};

const panelLabel = (panel) => PANEL_LABELS[panel] || (panel ? "the panel" : "the chat");

/**
 * A tab or section inside a panel, said in the panel's own words where we have
 * them. Anything unlisted falls back to the panel name, which is never wrong —
 * only less useful.
 */
const SUB_VIEW_LABELS = {
  "campaigns:drafts": "Drafts",
  "campaigns:live": "On Meta",
  "settings:account": "Account settings",
  "settings:billing": "Billing",
  "settings:notifications": "Notifications",
};

function subViewLabel(place) {
  const d = place?.data || {};
  if (d.campaignId) return d.draftView ? "that draft" : "that campaign";
  if (d.auditId) return "that page read";
  const tab = d.listTab || d.tab;
  return (tab && SUB_VIEW_LABELS[`${place.panel}:${tab}`]) || null;
}

/**
 * @param {object|null} place   the trail entry the button would take you to
 * @param {object|null} current where the owner is standing right now
 * @returns {string} a phrase that completes "Back to …" / "Forward to …"
 */
export function describePlace(place, current) {
  if (!place) return "";
  const here = current || {};

  // A different chat is the biggest move there is — say so first, whatever else
  // also changed, because landing in another conversation is the part that would
  // otherwise be a surprise.
  if ((place.convId || null) !== (here.convId || null)) return "a previous chat";

  if ((place.panel || null) !== (here.panel || null)) {
    return place.panel ? panelLabel(place.panel) : "the chat";
  }

  // Same panel, different subject — another campaign, another draft, another
  // page read. Name that, not the tab inside it: "Ad sets" is a lie about a
  // step that also leaves the campaign the owner is standing in.
  if (subjectKey(place) !== subjectKey(here)) {
    return subViewLabel(place) || panelLabel(place.panel);
  }

  // Same panel, same subject: the move is inside it. A panel that publishes a
  // view labels its own steps, because only it knows a search from a sort.
  if (place.view?.label) return place.view.label;

  return subViewLabel(place) || panelLabel(place.panel);
}
