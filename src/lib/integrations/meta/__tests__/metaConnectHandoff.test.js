import { describe, it, expect, vi, afterEach } from "vitest";
import { startMetaConnectHandoff } from "../embeddedSignup";
import { metaConnectPhase } from "../connectPhase";

/** Runs the handoff with FB.login answering `response` and the code exchange answering `exchange`. */
async function handoffWith(response, exchange = null) {
  vi.stubEnv("NEXT_PUBLIC_META_LOGIN_CONFIG_ID", "cfg");
  const store = new Map();
  vi.stubGlobal("localStorage", {
    setItem: (k, v) => store.set(k, v),
    getItem: (k) => store.get(k) ?? null,
  });
  const phases = [];
  vi.stubGlobal("window", {
    FB: { login: (callback) => { phases.push(metaConnectPhase()); callback(response); } },
    dispatchEvent: (e) => phases.push(e.detail),
  });
  if (exchange) vi.stubGlobal("fetch", vi.fn(async () => exchange));
  const onFailed = vi.fn();
  const onCancelled = vi.fn();
  startMetaConnectHandoff({ onFailed, onCancelled });
  await new Promise((r) => setTimeout(r, 0));
  const raw = store.get("oauth_callback_result");
  return { dropped: raw ? JSON.parse(raw) : null, onFailed, onCancelled, phases };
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

  /**
   * ⚠️ The tutorial's Meta step shows its skip off this. Without it, someone who
   * closed Meta's window had no way past the step, and chat stays locked until
   * the tutorial is done.
   */
  it("tells the caller about a cancel, so the tutorial can offer the skip", async () => {
    const { onCancelled } = await handoffWith({ status: "unknown", authResponse: null });
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it("does not report a cancel on a real connect", async () => {
    const { onCancelled } = await handoffWith(
      { authResponse: { code: "c" } },
      { ok: true, json: async () => ({ status: "connected", accounts: null }) },
    );
    expect(onCancelled).not.toHaveBeenCalled();
  });
});

/**
 * The phases every Connect Meta button and the Integrations card show. Without
 * "exchange", the seconds after Meta's window closed looked frozen.
 */
describe("the shared connect phase", () => {
  it("walks window, exchange, done on a connect", async () => {
    const { phases } = await handoffWith(
      { authResponse: { code: "c" } },
      { ok: true, json: async () => ({ status: "connected", accounts: null }) },
    );
    expect(phases.filter((p, i) => i === 0 || p !== phases[i - 1])).toEqual(["window", "exchange", "done"]);
  });

  it("clears on a cancel and on a failure, so nothing is left spinning", async () => {
    expect((await handoffWith({ authResponse: null })).phases.at(-1)).toBeNull();
    const failed = await handoffWith({ authResponse: { code: "c" } }, { ok: false, json: async () => ({ error: "x" }) });
    expect(failed.phases).toContain("exchange");
    expect(failed.phases.at(-1)).toBeNull();
  });
});
