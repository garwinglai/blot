import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BlotBuildingRow from "../BlotBuildingRow";
import { BUILD_ESTIMATE, BUILD_ESTIMATE_PHRASE } from "@/lib/ads/campaignFlow/buildEstimate";

/**
 * The row that stands in for a draft that does not exist yet.
 *
 * Two stages say two different true things, and saying the wrong one is worse than saying
 * nothing: "Blot has a few questions" while it is silently writing a strategy sends the owner
 * back to a chat that is not waiting on them.
 */
const render = (props) => renderToStaticMarkup(h(BlotBuildingRow, { onStop: () => {}, ...props }));

describe("while Blot is building", () => {
  it("names the product and how long the wait is", () => {
    const html = render({ stage: "building", productName: "Blot" });
    expect(html).toContain("Building your campaign for Blot");
    expect(html).toContain(BUILD_ESTIMATE);
  });

  // ⚠️ The estimate is the whole reason someone waits rather than closing the tab, and it is
  // the SAME constant the chat's resting status reads, so the two cannot promise different waits.
  it("promises the wait the chat promises", () => {
    expect(BUILD_ESTIMATE).toMatch(/3-4 minutes/);
    expect(BUILD_ESTIMATE_PHRASE).toContain("3-4 min");
  });

  it("says nothing is on Meta, because minutes of silence invites that worry", () => {
    expect(render({ stage: "building" })).toContain("Nothing is on Meta and nothing is spending");
  });

  it("does not send them to a chat that is not waiting on them", () => {
    expect(render({ stage: "building" })).not.toContain("Blot has a few questions");
  });
});

describe("while Blot is still asking", () => {
  it("sends them to the chat, and promises no time it cannot keep", () => {
    const html = render({ stage: "questions", productName: "Blot" });
    expect(html).toContain("Planning a campaign for Blot");
    expect(html).toContain("Blot has a few questions");
    expect(html).not.toContain(BUILD_ESTIMATE);
  });

  it("is the default, so a caller naming no stage never over-promises", () => {
    expect(render({})).toContain("Blot has a few questions");
  });
});

describe("the way out", () => {
  // ⚠️ Closing the only sign Blot is working means STOP, not hide: planning on after the row
  // is gone spends credits on a campaign nobody is waiting for.
  it("is labelled as stopping, not as hiding", () => {
    const html = render({ stage: "building", onBuildMyself: () => {} });
    expect(html).toContain("Stop Blot building this campaign");
    expect(html).toContain("Stop Blot and build myself");
  });
});
