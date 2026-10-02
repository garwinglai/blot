import { describe, it, expect } from "vitest";
import { __test } from "../router";

describe("defaultRepairText", () => {
  it("unwraps an answer nested one key too deep", async () => {
    const out = await __test.defaultRepairText({ text: '{"json":{"ads":[{"n":1}],"heard":null}}' });
    expect(JSON.parse(out)).toEqual({ ads: [{ n: 1 }], heard: null });
  });

  it("leaves a real one-field object and stray prose alone, apart from trimming", async () => {
    expect(await __test.defaultRepairText({ text: '{"fixes":[]}' })).toBe('{"fixes":[]}');
    expect(await __test.defaultRepairText({ text: 'Here it is: {"a":1} thanks' })).toBe('{"a":1}');
  });
});
