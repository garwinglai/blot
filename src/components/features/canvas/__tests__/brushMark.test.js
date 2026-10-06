import { describe, it, expect } from "vitest";
import { brushSize, markBox } from "../brushMark";

const full = { x: 0, y: 0, width: 1000, height: 2000 };

describe("brushSize", () => {
  it("scales with the shorter side and never vanishes", () => {
    expect(brushSize(full)).toBe(60);
    expect(brushSize({ width: 40, height: 40 })).toBe(8);
  });
});

describe("markBox", () => {
  it("pads the centre line by the brush radius", () => {
    expect(markBox([{ points: [100, 200, 300, 400] }], full, 60))
      .toEqual({ x0: 0.07, y0: 0.085, x1: 0.33, y1: 0.215 });
  });

  it("measures against the crop, which is the picture the model gets", () => {
    const crop = { x: 100, y: 100, width: 200, height: 200 };
    expect(markBox([{ points: [200, 200] }], crop, 20)).toEqual({ x0: 0.45, y0: 0.45, x1: 0.55, y1: 0.55 });
  });

  it("clamps a stroke that runs off the edge", () => {
    expect(markBox([{ points: [-50, 10, 1200, 30] }], full, 0)).toEqual({ x0: 0, y0: 0.005, x1: 1, y1: 0.015 });
  });

  it("is null with nothing painted", () => {
    expect(markBox([], full, 60)).toBeNull();
  });
});
