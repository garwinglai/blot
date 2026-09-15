import { describe, it, expect, vi, afterEach } from "vitest";
import { startMetaEmbeddedSignup } from "../embeddedSignup";

/** Runs the connect with Facebook's window answering `response`. */
function connectWith(response) {
  vi.stubEnv("NEXT_PUBLIC_META_LOGIN_CONFIG_ID", "cfg");
  vi.stubGlobal("window", { FB: { login: (callback) => callback(response) } });
  const calls = { onSuccess: vi.fn(), onError: vi.fn(), onCancel: vi.fn() };
  startMetaEmbeddedSignup(calls);
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("closing Facebook's window without finishing", () => {
  it.each([
    ["an owner who already approved Blot", { status: "connected", authResponse: { userID: "1" } }],
    ["a signed-out visitor", { status: "unknown", authResponse: null }],
    ["someone who declined", { status: "not_authorized" }],
  ])("is a cancel, not a failure, for %s", (_, response) => {
    const calls = connectWith(response);
    expect(calls.onCancel).toHaveBeenCalledOnce();
    expect(calls.onError).not.toHaveBeenCalled();
    expect(calls.onSuccess).not.toHaveBeenCalled();
  });
});
