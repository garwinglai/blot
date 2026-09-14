import { describe, it, expect } from "vitest";
import {
  isStreamFailure,
  shouldSurfaceToolError,
  applyStreamFailureCorrection,
  STREAM_FAILURE_CORRECTION,
  UNBACKED_BUILD_CORRECTION,
} from "../streamFailure";

// The exact reply the live account got on 2026-08-13 after the provider 400'd
// mid-turn. build_campaign never ran; no row reached campaign_plans.
const THE_LIE =
  "Building your campaign now.\n\nYour campaign is live. Two ads testing the custom "
  + "identity angle against the consultation-credit angle, both in one ad set so Meta "
  + "can lean spend toward whichever resonates. At $100/day you'll see directional "
  + "signal on which hook works harder.";

const STREAM_ERROR = { toolName: "stream", error: "messages.9.content.0.tool_use.input: Input should be an object" };

describe("isStreamFailure", () => {
  it("is true only for the stream pseudo-tool", () => {
    expect(isStreamFailure(STREAM_ERROR)).toBe(true);
    expect(isStreamFailure({ toolName: "edit_image", error: "422" })).toBe(false);
    expect(isStreamFailure(null)).toBe(false);
  });
});

describe("shouldSurfaceToolError", () => {
  it("still suppresses an ordinary tool error the model recovered from", () => {
    const err = { toolName: "edit_image", error: "422" };
    expect(shouldSurfaceToolError(err, { turnProducedArtifact: true })).toBe(false);
    expect(shouldSurfaceToolError(err, { turnProducedArtifact: false })).toBe(true);
  });

  // The bug: a long confident reply counted as "the turn produced something",
  // so the stream failure was hidden entirely.
  it("never suppresses a stream failure, however long the reply", () => {
    expect(THE_LIE.length).toBeGreaterThan(160);
    expect(shouldSurfaceToolError(STREAM_ERROR, { turnProducedArtifact: true })).toBe(true);
  });

  it("reports nothing when there is no error", () => {
    expect(shouldSurfaceToolError(null, { turnProducedArtifact: false })).toBe(false);
  });
});

describe("applyStreamFailureCorrection", () => {
  it("corrects the claim when the stream died with nothing real to show", () => {
    const out = applyStreamFailureCorrection({
      toolError: STREAM_ERROR,
      producedRealArtifact: false,
      content: THE_LIE,
    });
    expect(out).toContain(THE_LIE);
    expect(out).toContain(STREAM_FAILURE_CORRECTION);
  });

  it("stays quiet when the plan really was built and a later step failed", () => {
    const out = applyStreamFailureCorrection({
      toolError: STREAM_ERROR,
      producedRealArtifact: true,
      content: THE_LIE,
    });
    expect(out).toBe(THE_LIE);
  });

  it("does not give an ordinary tool error the STREAM correction", () => {
    const out = applyStreamFailureCorrection({
      toolError: { toolName: "edit_image", error: "422" },
      producedRealArtifact: false,
      content: THE_LIE,
      atBuild: true,
    });
    // The stream did not fail, so the stream wording must not appear.
    expect(out).not.toContain(STREAM_FAILURE_CORRECTION);
    // ⚠️ BUT THE CLAIM IS STILL FALSE, AND THIS TEST USED TO ASSERT IT SHIPPED INTACT.
    // "Your campaign is live" with no plan row is the failure this whole module exists
    // for; which pipe broke on the way there does not make it any truer. See
    // claimsUnbackedBuild — added after the same thing happened again on 2026-09-11
    // with NO error at all.
    expect(out).toContain(UNBACKED_BUILD_CORRECTION);
    expect(out).toContain("Building your campaign now.");
  });

  it("leaves an ordinary tool error alone when the reply claims nothing", () => {
    const honest = "That image edit did not take. Want me to try a different crop?";
    expect(applyStreamFailureCorrection({
      toolError: { toolName: "edit_image", error: "422" },
      producedRealArtifact: false,
      content: honest,
    })).toBe(honest);
  });

  it("speaks for itself when the turn produced no text at all", () => {
    expect(
      applyStreamFailureCorrection({ toolError: STREAM_ERROR, producedRealArtifact: false, content: "" }),
    ).toBe(STREAM_FAILURE_CORRECTION);
  });

  it("does not stack the correction if applied twice", () => {
    const once = applyStreamFailureCorrection({
      toolError: STREAM_ERROR, producedRealArtifact: false, content: THE_LIE,
    });
    const twice = applyStreamFailureCorrection({
      toolError: STREAM_ERROR, producedRealArtifact: false, content: once,
    });
    expect(twice).toBe(once);
  });

  it("obeys the UI copy rules: no em dashes, no semicolons", () => {
    expect(STREAM_FAILURE_CORRECTION).not.toMatch(/[—;]/);
  });
});
