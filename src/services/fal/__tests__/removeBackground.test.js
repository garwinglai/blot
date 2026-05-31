import { describe, it, expect, vi, beforeEach } from "vitest";

// removeBackground must keep its string|null contract — prepareImages.js does
// `if (processedUrl)` and falls back to the original URL on falsy. These tests
// are the regression guard for that contract after the run.js refactor.
const { mockRunFalOp } = vi.hoisted(() => ({ mockRunFalOp: vi.fn() }));
vi.mock("../run", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runFalOp: mockRunFalOp };
});

import { removeBackground } from "../removeBackground";

beforeEach(() => mockRunFalOp.mockReset());

describe("removeBackground (string|null contract)", () => {
  it("returns the URL string on success", async () => {
    mockRunFalOp.mockResolvedValue({ ok: true, data: { image: { url: "https://x/t.png" } } });
    const r = await removeBackground("https://x/in.jpg");
    expect(r).toBe("https://x/t.png");
  });

  it("returns null (NOT an error object) when the op fails", async () => {
    mockRunFalOp.mockResolvedValue({ ok: false, error: "busy", suggestion: "retry" });
    const r = await removeBackground("https://x/in.jpg");
    expect(r).toBeNull(); // critical: prepareImages relies on falsy, never {error}
  });

  it("returns null when the response carries no image URL", async () => {
    mockRunFalOp.mockResolvedValue({ ok: true, data: {} });
    const r = await removeBackground("https://x/in.jpg");
    expect(r).toBeNull();
  });
});
