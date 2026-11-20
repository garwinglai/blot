/**
 * A full-size ad (about 7 MB as base64) in a request body is over Vercel's 4.5 MB
 * limit, so "Use this version" returned 413. Edited pictures now go straight to
 * storage and the save route claims them by path. The path comes from the browser,
 * so the claim must refuse anyone else's file and anything that isn't an image.
 */

import { describe, it, expect, vi } from "vitest";
import { stageUploadPath, isOwnStagedPath, sniffImageMime, claimStagedImage } from "../stagedImage";

const USER = "918f4a2c-511f-40d1-ab0f-33bd5426d9b2";
const OTHER = "11111111-2222-3333-4444-555555555555";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);

function fakeStorage(bytes, { copyError = null } = {}) {
  const bucket = {
    download: vi.fn(async () => (bytes ? { data: new Blob([bytes]), error: null } : { data: null, error: { message: "nf" } })),
    copy: vi.fn(async () => ({ error: copyError })),
    remove: vi.fn(async () => ({ error: null })),
  };
  return { bucket, supabase: { storage: { from: () => bucket } } };
}

describe("stageUploadPath", () => {
  it("gives the user a slot of their own that the claim accepts", () => {
    const p = stageUploadPath(USER, "image/png");
    expect(p).toMatch(new RegExp(`^${USER}/staged/.+\\.png$`));
    expect(isOwnStagedPath(USER, p)).toBe(true);
  });

  it("refuses a type that isn't a picture", () => {
    expect(stageUploadPath(USER, "image/svg+xml")).toBeNull();
  });
});

describe("isOwnStagedPath", () => {
  const mine = stageUploadPath(USER, "image/png");
  it("refuses another user's slot", () => expect(isOwnStagedPath(OTHER, mine)).toBe(false));
  it("refuses a path that climbs out", () => expect(isOwnStagedPath(USER, `${USER}/staged/../${OTHER}/x.png`)).toBe(false));
  it("refuses a file outside staging, like an existing asset", () => expect(isOwnStagedPath(USER, `${USER}/123_abc.png`)).toBe(false));
});

describe("sniffImageMime", () => {
  it("reads the real type from the bytes", () => {
    expect(sniffImageMime(PNG)).toBe("image/png");
    expect(sniffImageMime(JPG)).toBe("image/jpeg");
    expect(sniffImageMime(WEBP)).toBe("image/webp");
  });
  it("refuses anything else", () => expect(sniffImageMime(Buffer.from("<svg xmlns='x'></svg>"))).toBeNull());
});

describe("claimStagedImage", () => {
  const staged = stageUploadPath(USER, "image/png");

  it("copies a real picture to where the route keeps it, named by its true type", async () => {
    const { supabase, bucket } = fakeStorage(JPG);
    const out = await claimStagedImage(supabase, USER, staged, (ext) => `${USER}/final.${ext}`);
    expect(out).toEqual({ ok: true, path: `${USER}/final.jpg`, mime: "image/jpeg", size: JPG.length });
    expect(bucket.copy).toHaveBeenCalledWith(staged, `${USER}/final.jpg`);
    expect(bucket.remove).toHaveBeenCalledWith([staged]);
  });

  it("never touches storage for someone else's path", async () => {
    const { supabase, bucket } = fakeStorage(PNG);
    const out = await claimStagedImage(supabase, OTHER, staged, () => "x");
    expect(out.ok).toBe(false);
    expect(bucket.download).not.toHaveBeenCalled();
  });

  it("deletes an upload that isn't a picture", async () => {
    const { supabase, bucket } = fakeStorage(Buffer.from("not an image at all"));
    const out = await claimStagedImage(supabase, USER, staged, () => "x");
    expect(out.ok).toBe(false);
    expect(bucket.remove).toHaveBeenCalledWith([staged]);
  });

  it("says so when the upload never arrived", async () => {
    const { supabase } = fakeStorage(null);
    expect((await claimStagedImage(supabase, USER, staged, () => "x")).status).toBe(404);
  });
});
