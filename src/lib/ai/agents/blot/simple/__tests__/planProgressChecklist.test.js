/**
 * The plan build's progress checklist, specifically the landing-page row.
 *
 * This row is the only place the owner ever learns Blot opened their page (a clean page leaves
 * no mark on the brief), so it has to be exactly as truthful as the work: present when the check
 * ran, absent when it didn't. It is APPENDED when the check starts rather than predicted up
 * front, because the objective the strategist settles on can differ from the one passed in.
 *
 * Modelled directly on the emitter in proposeCampaignPlan so the contract is pinned even though
 * the surrounding tool needs a full chat context to run.
 */
import { describe, it, expect, vi } from "vitest";

// Mirrors the emitter block in runCampaignPlanEmit.
function buildProgress(emitSSE) {
  const progressSteps = ["Building your strategy", "Assembling your plan"];
  const assembleIdx = 1;
  const emitProgress = (activeIdx) => {
    if (typeof emitSSE !== "function") return;
    emitSSE({
      type: "pipeline_plan",
      steps: progressSteps.map((label, i) => ({
        label,
        status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
      })),
    });
  };
  const onDestinationCheckStart = () => {
    progressSteps.push("Checking your landing page");
    emitProgress(progressSteps.length - 1);
  };
  return { progressSteps, assembleIdx, emitProgress, onDestinationCheckStart };
}

const lastSteps = (emit) => emit.mock.calls.at(-1)[0].steps;
const labels = (steps) => steps.map((s) => s.label);

describe("the landing-page row appears only when the check really runs", () => {
  it("is absent for a build where the check never starts", () => {
    const emit = vi.fn();
    const p = buildProgress(emit);
    p.emitProgress(0);
    p.emitProgress(p.assembleIdx);
    p.emitProgress(p.progressSteps.length); // all done

    expect(labels(lastSteps(emit))).toEqual(["Building your strategy", "Assembling your plan"]);
    expect(lastSteps(emit).every((s) => s.status === "done")).toBe(true);
  });

  it("appears ACTIVE the moment the check starts, with the earlier rows done", () => {
    const emit = vi.fn();
    const p = buildProgress(emit);
    p.emitProgress(0);
    p.emitProgress(p.assembleIdx);
    p.onDestinationCheckStart();

    const steps = lastSteps(emit);
    expect(labels(steps)).toEqual([
      "Building your strategy",
      "Assembling your plan",
      "Checking your landing page",
    ]);
    expect(steps.map((s) => s.status)).toEqual(["done", "done", "active"]);
  });

  it("completes with the rest once the build finishes", () => {
    const emit = vi.fn();
    const p = buildProgress(emit);
    p.emitProgress(p.assembleIdx);
    p.onDestinationCheckStart();
    p.emitProgress(p.progressSteps.length);

    const steps = lastSteps(emit);
    expect(steps).toHaveLength(3);
    expect(steps.every((s) => s.status === "done")).toBe(true);
  });

  it("never leaves the row hanging when the check bails after the row went up", () => {
    // Belt-and-braces: even if onStart fired and the check then returned nothing, the final
    // all-done emit must still close the row rather than spinning forever.
    const emit = vi.fn();
    const p = buildProgress(emit);
    p.onDestinationCheckStart();
    p.emitProgress(p.progressSteps.length);
    expect(lastSteps(emit).every((s) => s.status === "done")).toBe(true);
  });

  it("is a no-op without a stream (non-chat callers pass no emitSSE)", () => {
    const p = buildProgress(undefined);
    expect(() => {
      p.emitProgress(0);
      p.onDestinationCheckStart();
    }).not.toThrow();
  });
});
