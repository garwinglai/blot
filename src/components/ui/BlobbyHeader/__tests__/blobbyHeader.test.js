import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// motion and next/image both need a browser; the geometry under test is the
// wrapper's own margin, so they render as plain elements here.
vi.mock("motion/react", () => ({
  motion: new Proxy({}, { get: (_, tag) => ({ children, ...p }) => h(String(tag), strip(p), children) }),
}));
vi.mock("next/image", () => ({ default: (p) => h("img", strip(p)) }));
const strip = ({ initial, animate, transition, ...rest }) => rest;

const { default: BlobbyHeader } = await import("../BlobbyHeader");

/**
 * ⚠️ THE TRAIL IS ABSOLUTE, SO IT COSTS NO LAYOUT AND A CENTRED PARENT HANGS IT
 * OFF THE TOP OF THE PANE. Every surface that shows Blottie centres it, so the
 * reserved margin is what keeps the blobs on screen.
 */
describe("BlobbyHeader", () => {
  it("reserves room for the trail by default, so a centred pane cannot clip it", () => {
    expect(renderToStaticMarkup(h(BlobbyHeader))).toMatch(/margin-top:164px/);
  });

  it("reserves only what a shortened trail needs", () => {
    expect(renderToStaticMarkup(h(BlobbyHeader, { trailSteps: 3 }))).toMatch(/margin-top:112px/);
  });

  it("reserves nothing when a caller sits Blottie inline", () => {
    expect(renderToStaticMarkup(h(BlobbyHeader, { reserveTrailSpace: false }))).not.toContain("margin-top");
  });
});
