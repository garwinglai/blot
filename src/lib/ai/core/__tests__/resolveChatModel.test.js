import { describe, it, expect } from "vitest";
import { resolveChatModel } from "../resolveChatModel";
import { MODELS, QUALITY } from "../modelRegistry";

// These assert the ROUTING CONTRACT (what a turn is guaranteed to get), not a
// literal model id. Hardcoding ids meant every model swap broke the suite for no
// real reason — and worse, a swap to an UNREGISTERED id would still pass.
const capsOf = (id) => MODELS[id]?.capabilities;
const qualityOf = (id) => capsOf(id)?.quality;

describe("resolveChatModel: quality bias", () => {
  // The core promise of Auto. Light conversation used to fall to the cheap tier;
  // it is also the surface users judge Blot on, so Auto answers it with a
  // flagship. If this test flips, Auto has quietly become a cost optimizer again.
  it("answers light conversation with a flagship, not the cheap tier", () => {
    const id = resolveChatModel({ mode: "converse" });
    expect(qualityOf(id)).toBeGreaterThanOrEqual(QUALITY.HIGH);
    expect(MODELS[id].tier).toBe("flagship");
  });

  it("gives analysis the strongest reasoning model available", () => {
    expect(qualityOf(resolveChatModel({ mode: "analyze" }))).toBe(QUALITY.TOP);
  });

  it("holds the quality floor for planning turns", () => {
    expect(qualityOf(resolveChatModel({ mode: "plan" }))).toBeGreaterThanOrEqual(QUALITY.HIGH);
  });

  it("never drops below the floor for an unknown or missing mode", () => {
    for (const mode of [undefined, "nonsense", ""]) {
      expect(qualityOf(resolveChatModel({ mode })), `mode=${mode}`)
        .toBeGreaterThanOrEqual(QUALITY.HIGH);
    }
    expect(qualityOf(resolveChatModel({}))).toBeGreaterThanOrEqual(QUALITY.HIGH);
  });
});

describe("resolveChatModel: hard capability gates", () => {
  // The live correctness hole this replaced: a video turn could route to Claude,
  // which cannot decode video. It either errors or silently describes footage it
  // never saw. Quality ranking must never override modality.
  it("routes any video turn to a model that can actually read video", () => {
    for (const mode of ["analyze", "plan", "converse"]) {
      const id = resolveChatModel({ mode, hasVideo: true });
      expect(capsOf(id)?.video, `${mode} + video → ${id}`).toBe(true);
    }
  });

  it("keeps video routing even when the turn also wants tools and thinking", () => {
    const id = resolveChatModel({
      mode: "analyze", hasVideo: true, needsTools: true, needsExtendedThinking: true,
    });
    expect(capsOf(id)?.video).toBe(true);
  });

  it("gives a tool-driving turn a model rated strong at tool loops", () => {
    const id = resolveChatModel({ mode: "converse", needsTools: true });
    expect(capsOf(id)?.tools).toBe("strong");
  });

  it("gives an image turn a vision model", () => {
    expect(capsOf(resolveChatModel({ mode: "converse", hasImages: true }))?.vision).toBe(true);
  });
});

describe("resolveChatModel: contract", () => {
  it("only ever returns ids that exist in the registry", () => {
    const flags = [true, false];
    for (const mode of ["plan", "analyze", "converse", undefined, "nonsense"]) {
      for (const hasVideo of flags) {
        for (const needsTools of flags) {
          for (const needsExtendedThinking of flags) {
            const id = resolveChatModel({ mode, hasVideo, needsTools, needsExtendedThinking });
            expect(MODELS[id], `${mode}/${hasVideo}/${needsTools} → unregistered "${id}"`).toBeTruthy();
          }
        }
      }
    }
  });

  it("never lets extended thinking lower the bar", () => {
    for (const mode of ["analyze", "plan", "converse"]) {
      const plain = qualityOf(resolveChatModel({ mode }));
      const thinking = qualityOf(resolveChatModel({ mode, needsExtendedThinking: true }));
      expect(thinking, mode).toBeGreaterThanOrEqual(plain);
    }
  });
});
