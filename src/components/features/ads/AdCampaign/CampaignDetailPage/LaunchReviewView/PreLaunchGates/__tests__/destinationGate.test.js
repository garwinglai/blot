import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DestinationGate from "../DestinationGate";
import { checkDestination } from "@/services/meta/checks/checkDestination";

/** The Review row for ads with no link opens the first one, where its Destination goes. */
const gate = checkDestination({
  planData: { objective: "OUTCOME_SALES", campaigns: [{ objective: "OUTCOME_SALES", ad_sets: [{}] }] },
  creatives: [{ ad_index: 1, ad_set_index: 0 }],
});

describe("DestinationGate", () => {
  it("offers to open the ad that is missing its link", () => {
    const html = renderToStaticMarkup(h(DestinationGate, { gate, onGoToAd: () => {} }));
    expect(html).toContain("Add a link to Ad 2");
    expect(html).toContain("Add the link");
  });

  it("offers nothing once the campaign is launched", () => {
    const html = renderToStaticMarkup(h(DestinationGate, { gate, onGoToAd: () => {}, locked: true }));
    expect(html).not.toContain("<button");
  });
});
