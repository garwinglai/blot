import { describe, it, expect } from "vitest";
import { photoFaults } from "../checkAdCopy";

describe("photoFaults: the writer's photo notes, kept off the owner's check list", () => {
  it("finds a comparison whose photo shows one side (Northgate, dogfood 2026-10-26)", () => {
    const concepts = [{ id: "Idea 3", hook: "x", design: { picture: "Retainer agency vs Northgate, two columns side by side", photo: "A single skincare bottle on a styled set", build: "layout" } }];
    expect(photoFaults(concepts)[0]).toMatch(/compares two things/);
  });

  it("says nothing about a picture build or a photo that holds both sides", () => {
    expect(photoFaults([{ id: "A", design: { picture: "Before and after side by side", photo: null, build: "picture" } }])).toEqual([]);
    expect(photoFaults([{ id: "B", design: { picture: "Before and after side by side", photo: "One photo split down the middle: left the dated kitchen, right the same kitchen remodeled", build: "layout" } }])).toEqual([]);
  });
});
