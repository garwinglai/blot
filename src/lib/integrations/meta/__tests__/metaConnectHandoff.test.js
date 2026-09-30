import { describe, it, expect, vi, afterEach } from "vitest";
import { startMetaConnectHandoff } from "../embeddedSignup";

/** Runs the handoff with FB.login answering `response` and the code exchange answering `exchange`. */
async function handoffWith(response, exchange = null) {
  vi.stubEnv("NEXT_PUBLIC_META_LOGIN_CONFIG_ID", "cfg");
  const store = new Map();
  vi.stubGlobal("localStorage", {
    setItem: (k, v) => store.set(k, v),
    getItem: (k) => store.get(k) ?? null,
  });
  vi.stubGlobal("window", { FB: { login: (callback) => callback(response) } });
  if (exchange) vi.stubGlobal("fetch", vi.fn(async () => exchange));
  const onFailed = vi.fn();
  startMetaConnectHandoff({ onFailed });
  await new Promise((r) => setTimeout(r, 0));
  const raw = store.get("oauth_callback_result");
  return { dropped: raw ? JSON.parse(raw) : null, onFailed };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// The Integrations panel runs the default account and pixel dialogs off this drop,
// so a tutorial connect gets the same steps as a Settings one.
describe("startMetaConnectHandoff", () => {
  it("drops a connected result with the saved accounts", async () => {
    const accounts = { accounts: [{ id: "act_1" }, { id: "act_2" }], count: 2 };
    const { dropped, onFailed } = await handoffWith(
      { authResponse: { code: "c" } },
      { ok: true, json: async () => ({ status: "connected", accounts }) },
    );
    expect(dropped).toMatchObject({ type: "oauth_callback", integration: "meta", status: "connected", accounts });
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("drops a failure and tells the caller", async () => {
    const { dropped, onFailed } = await handoffWith(
      { authResponse: { code: "c" } },
      { ok: false, json: async () => ({ error: "Failed to save integration" }) },
    );
    expect(dropped).toMatchObject({ error: "meta_failed", message: "Failed to save integration" });
    expect(onFailed).toHaveBeenCalledWith("Failed to save integration");
  });

  it("drops a cancel without calling it a failure", async () => {
    const { dropped, onFailed } = await handoffWith({ status: "unknown", authResponse: null });
    expect(dropped).toMatchObject({ error: "meta_denied" });
    expect(onFailed).not.toHaveBeenCalled();
  });
});
