import { describe, it, expect, afterEach } from "vitest";
import { isStreamAbortOnDisconnectEnabled } from "../streamAbortFlag";

const ORIGINAL = process.env.STREAM_ABORT_ON_DISCONNECT;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.STREAM_ABORT_ON_DISCONNECT;
  else process.env.STREAM_ABORT_ON_DISCONNECT = ORIGINAL;
});

describe("isStreamAbortOnDisconnectEnabled", () => {
  it("defaults ON when unset (abort-on-disconnect is the standing behavior)", () => {
    delete process.env.STREAM_ABORT_ON_DISCONNECT;
    expect(isStreamAbortOnDisconnectEnabled()).toBe(true);
  });

  it("OFF only for the exact kill-switch string 'false'", () => {
    process.env.STREAM_ABORT_ON_DISCONNECT = "false";
    expect(isStreamAbortOnDisconnectEnabled()).toBe(false);
  });

  it("ON for any other value (including 'true', '1', '')", () => {
    for (const v of ["true", "1", "TRUE", "yes", ""]) {
      process.env.STREAM_ABORT_ON_DISCONNECT = v;
      expect(isStreamAbortOnDisconnectEnabled()).toBe(true);
    }
  });
});
