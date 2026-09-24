/**
 * Which switch an agent is offered, and the one case where offering the wrong one costs
 * somebody a wasted run and an alarming notification.
 *
 * Both the campaign footer's chip and the settings row ask this. The row used to answer it on
 * its own and got it wrong: a play button on every paused agent, finished campaigns included.
 */
import { describe, it, expect } from "vitest";
import { agentToggle } from "../agentToggle";
import { AUTO_PAUSED_REASON } from "../agentDefaults";

const agent = (over = {}) => ({ is_active: false, paused_reason: AUTO_PAUSED_REASON, ...over });

describe("agentToggle", () => {
  /**
   * ⚠️ NOT A NO-OP, A FOOTGUN. A plain `is_active: true` PATCH does arm the agent (the
   * re-parking branch only fires when an agent is MOVED to another campaign), so it gets a real
   * next run, wakes, finds nothing on Meta, parks itself again and says "your agent is paused".
   */
  it("offers nothing while the campaign is not live", () => {
    expect(agentToggle(agent(), false)).toBeNull();
    expect(agentToggle(agent({ is_active: true, paused_reason: null }), false)).toBeNull();
  });

  it("offers the direction that is actually available once it is live", () => {
    expect(agentToggle(agent({ is_active: true, paused_reason: null }), true)).toBe("pause");
    expect(agentToggle(agent({ paused_reason: null }), true)).toBe("resume");
    expect(agentToggle(agent({ paused_reason: "out_of_credits" }), true)).toBe("resume");
  });

  it("offers nothing when there is no agent to switch", () => {
    expect(agentToggle(null, true)).toBeNull();
  });
});
