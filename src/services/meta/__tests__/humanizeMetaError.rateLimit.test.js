import { describe, it, expect } from "vitest";
import { humanizeMetaError } from "../humanizeMetaError";

describe("humanizeMetaError — rate limits", () => {
  it("says to wait, not Meta's raw text", () => {
    const err = Object.assign(new Error("(#613) Calls to this API have exceeded the concurrent request rate limit of 1 calls per 30 seconds."), { code: 613 });
    expect(humanizeMetaError(err)).toMatch(/Wait about 30 seconds, then approve again/);
    expect(humanizeMetaError(Object.assign(new Error("x"), { metaError: { code: 17 } }))).toMatch(/Wait about 30 seconds/);
  });
});
