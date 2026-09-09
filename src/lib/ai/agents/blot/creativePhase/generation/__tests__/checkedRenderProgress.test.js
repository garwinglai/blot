/**
 * What the owner watches while an ad is checked, and re-drawn when it fails.
 *
 * ⚠️ THE BUG THIS LOCKS DOWN, reported 2026-09-09 as "some type of race condition —
 * it checks both, then rechecks both before the image loads".
 *
 * It was not a race. `renderCreative` starts its OWN checklist on every call, and this
 * wrapper calls it twice whenever the defect screen rejects an ad — roughly one render
 * in three to six, per the rate recorded in renderCreativeChecked. So a rerolled ad ran
 * the list to all-done, sat frozen through a silent 3-5s inspection, then RESTARTED the
 * same rows from zero under a fresh runId. Every visible sign said "finished"; the two
 * things actually happening, the check and the redraw, were named nowhere.
 *
 * The fix is not to hide the second render, it is to say what it is: one list for the
 * whole job, the inspection as a real row, the redraw APPENDED at the moment it is
 * decided rather than predicted for the majority of ads that never need one.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const renderCreative = vi.fn();
const inspectAdImage = vi.fn();

vi.mock("@/lib/ads/creative/renderCreative", () => ({
  renderCreative: (...a) => renderCreative(...a),
}));
vi.mock("../inspectAdImage", () => ({ inspectAdImage: (...a) => inspectAdImage(...a) }));

const { renderCreativeChecked } = await import("../renderCreativeChecked");

/** A progress handle that records the list exactly as the client would receive it. */
function fakeProgress() {
  const rows = [];
  let active = 0;
  const frames = [];
  const snap = () => frames.push(
    rows.map((label, i) => `${i < active ? "done" : i === active ? "active" : "pending"}:${label}`),
  );
  return {
    frames,
    rows,
    seed: (...labels) => { rows.push(...labels); snap(); },
    advance: (i) => { active = i; snap(); },
    next: () => { active += 1; snap(); },
    append: (label) => { rows.push(label); snap(); return rows.length - 1; },
    finish: () => { active = rows.length; snap(); },
    clear: vi.fn(),
  };
}

const OK = { ok: true, url: "https://img-1.png", width: 1024, height: 1024 };
const OK2 = { ok: true, url: "https://img-2.png", width: 1024, height: 1024 };
const CLEAN = { usable: true, defects: [] };
const BROKEN = { usable: false, defects: ["garbled_text"], notes: null };

const ARGS = { intent: "ad", approvedPrompt: "a shot", ctx: {} };

beforeEach(() => {
  renderCreative.mockReset().mockResolvedValue(OK);
  inspectAdImage.mockReset().mockResolvedValue(CLEAN);
});

describe("the render never starts a checklist of its own", () => {
  it("silences renderCreative on both passes, so nothing can restart the list", async () => {
    inspectAdImage.mockResolvedValueOnce(BROKEN).mockResolvedValueOnce(CLEAN);
    renderCreative.mockResolvedValueOnce(OK).mockResolvedValueOnce(OK2);

    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress });

    expect(renderCreative).toHaveBeenCalledTimes(2);
    for (const call of renderCreative.mock.calls) {
      expect(call[0].progressLabels).toBeNull();
    }
  });

  it("starts one itself when given labels instead of a running list", async () => {
    await renderCreativeChecked({ renderArgs: ARGS, progressLabels: ["Recreating that ad"] });
    expect(renderCreative.mock.calls[0][0].progressLabels).toBeNull();
  });

  // Background work (the campaign build) has nobody watching and passes neither.
  it("stays silent when no list was asked for", async () => {
    const out = await renderCreativeChecked({ renderArgs: ARGS });
    expect(out.ok).toBe(true);
    expect(renderCreative.mock.calls[0][0].progressLabels).toBeNull();
  });
});

describe("a clean ad", () => {
  it("shows the check as a real row, then completes", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress });

    expect(progress.rows).toEqual(["Drawing your ad", "Checking it over"]);
    expect(progress.frames.at(-1)).toEqual(["done:Drawing your ad", "done:Checking it over"]);
  });

  // ⚠️ The inspection is 3-5s and used to run under an all-done list, which is what
  // made the wait read as a stall. It has to be ACTIVE while it runs.
  it("spins the check row while the inspection is actually running", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    inspectAdImage.mockImplementation(async () => {
      expect(progress.frames.at(-1)).toEqual(["done:Drawing your ad", "active:Checking it over"]);
      return CLEAN;
    });
    await renderCreativeChecked({ renderArgs: ARGS, progress });
    expect(inspectAdImage).toHaveBeenCalledOnce();
  });

  // ⚠️ APPENDED, NEVER PREDICTED. Most ads never reroll, so a redraw row put up front
  // is a checklist that lies the other way — promising work that will not happen.
  it("never puts up a redraw row for an ad that did not need one", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress });
    expect(progress.rows).not.toContain("Drawing it again");
  });
});

describe("an ad that came back broken", () => {
  beforeEach(() => {
    inspectAdImage.mockReset().mockResolvedValueOnce(BROKEN).mockResolvedValueOnce(CLEAN);
    renderCreative.mockReset().mockResolvedValueOnce(OK).mockResolvedValueOnce(OK2);
  });

  it("names the redraw instead of restarting the list", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    const out = await renderCreativeChecked({ renderArgs: ARGS, progress });

    expect(out.retried).toBe(true);
    expect(progress.rows).toEqual([
      "Drawing your ad",
      "Checking it over",
      "Drawing it again",
      "Checking it over",
    ]);
  });

  // The list only ever grows: no row that was done goes back to pending, which is
  // exactly what a restarted second list looked like.
  it("only ever moves forward", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress });

    const doneCount = (frame) => frame.filter((r) => r.startsWith("done:")).length;
    const counts = progress.frames.map(doneCount);
    for (let i = 1; i < counts.length; i += 1) {
      expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
    }
  });

  it("ends with every row done, including the second check", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress });
    expect(progress.frames.at(-1).every((r) => r.startsWith("done:"))).toBe(true);
  });
});

describe("when things go wrong", () => {
  it("drops the list when the first render fails, so no half-spun row is left", async () => {
    renderCreative.mockReset().mockResolvedValue({ ok: false, error: "Model refused." });
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    const out = await renderCreativeChecked({ renderArgs: ARGS, progress });

    expect(out.ok).toBe(false);
    expect(progress.clear).toHaveBeenCalledOnce();
  });

  // ⚠️ The FIRST ad still ships when the redraw fails, so clearing the list here would
  // erase the checklist for a picture the owner is about to see.
  it("completes the list when the redraw fails but the first ad still ships", async () => {
    inspectAdImage.mockReset().mockResolvedValue(BROKEN);
    renderCreative.mockReset()
      .mockResolvedValueOnce(OK)
      .mockResolvedValueOnce({ ok: false, error: "Model refused." });

    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    const out = await renderCreativeChecked({ renderArgs: ARGS, progress });

    expect(out.url).toBe(OK.url);
    expect(progress.clear).not.toHaveBeenCalled();
    expect(progress.frames.at(-1).every((r) => r.startsWith("done:"))).toBe(true);
  });

  it("completes the list without a check row when inspection is switched off", async () => {
    const progress = fakeProgress();
    progress.seed("Drawing your ad");
    await renderCreativeChecked({ renderArgs: ARGS, progress, enabled: false });

    expect(inspectAdImage).not.toHaveBeenCalled();
    expect(progress.rows).toEqual(["Drawing your ad"]);
    expect(progress.frames.at(-1)).toEqual(["done:Drawing your ad"]);
  });
});
