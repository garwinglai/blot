/**
 * Every approval tool tells the model the change is lined up and nothing has run. A bare card
 * read as "done" and chat said so (dogfood, 2026-10-29).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createEditAdSetTool } from "../editAdSet";
import { AWAITING_APPROVAL } from "../awaitingApproval";

const dir = path.resolve(__dirname, "..");

describe("approval tools say nothing has run yet", () => {
  it("edit_ad_set's result carries the status beside the card", async () => {
    const tool = createEditAdSetTool({ hasCampaignContext: true });
    const out = JSON.parse(await tool.execute({ entity_id: "1", entity_name: "Broad", edit: "audience", age_min: 25, change_summary: "Raise the minimum age to 25", reason: "18-24 spent $14 for no leads" }));
    expect(out.status).toBe(AWAITING_APPROVAL);
    expect(out.pending_action.action).toBe("campaign_action");
  });

  it("every tool that makes an approval card returns the status with it", () => {
    const makers = fs.readdirSync(dir).filter((f) => f.endsWith(".js"))
      .filter((f) => fs.readFileSync(path.join(dir, f), "utf8").includes('action: "campaign_action"'));
    expect(makers.length).toBeGreaterThanOrEqual(9);
    for (const f of makers) {
      const states = fs.readFileSync(path.join(dir, f), "utf8").includes("status: AWAITING_APPROVAL");
      expect({ f, states }).toEqual({ f, states: true });
    }
  });
});
