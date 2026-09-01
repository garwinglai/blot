import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { openOAuthPopup, reserveOAuthPopup, sendPopupTo, closeOAuthPopup } from "../oauthPopup";

/**
 * ⚠️ THE CONTRACT UNDER TEST IS "A BLOCKED POPUP RETURNS NULL AND NEVER THROWS".
 * Every caller branches on that null to fall back to a full-page redirect, so a
 * throw here would skip the fallback and leave the visitor on a spinner with no
 * window and no redirect — which is exactly the Shopify symptom these helpers
 * exist to fix.
 */

const realWindow = globalThis.window;

function stubWindow(open) {
  globalThis.window = {
    open,
    screenX: 0,
    screenY: 0,
    outerWidth: 1440,
    outerHeight: 900,
  };
}

beforeEach(() => stubWindow(vi.fn(() => ({ closed: false, location: {} }))));

afterEach(() => {
  if (realWindow === undefined) delete globalThis.window;
  else globalThis.window = realWindow;
});

describe("openOAuthPopup", () => {
  it("names and sizes the window", () => {
    openOAuthPopup("shopify_oauth", "https://example.com/connect");
    const [url, name, features] = window.open.mock.calls[0];
    expect(url).toBe("https://example.com/connect");
    expect(name).toBe("shopify_oauth");
    expect(features).toContain("width=600");
    expect(features).toContain("height=700");
  });

  it("returns null when the browser refuses, rather than undefined", () => {
    stubWindow(vi.fn(() => null));
    expect(openOAuthPopup("x")).toBeNull();
  });

  it("returns null when window.open throws", () => {
    stubWindow(vi.fn(() => { throw new Error("blocked"); }));
    expect(() => openOAuthPopup("x")).not.toThrow();
    expect(openOAuthPopup("x")).toBeNull();
  });
});

describe("reserveOAuthPopup", () => {
  /**
   * ⚠️ about:blank IS THE POINT. The window has to exist before the async work
   * starts, because the click's transient activation expires during it — by the
   * time Shopify detection answers, opening a window is no longer allowed.
   */
  it("opens a blank window to be pointed later", () => {
    reserveOAuthPopup("shopify_oauth");
    expect(window.open.mock.calls[0][0]).toBe("about:blank");
  });
});

describe("sendPopupTo", () => {
  it("navigates a reserved window and hands it back", () => {
    const popup = { closed: false, location: {} };
    expect(sendPopupTo(popup, "https://example.com/go")).toBe(popup);
    expect(popup.location.href).toBe("https://example.com/go");
  });

  it("returns null for a window the visitor already closed", () => {
    expect(sendPopupTo({ closed: true, location: {} }, "https://example.com")).toBeNull();
    expect(sendPopupTo(null, "https://example.com")).toBeNull();
  });

  it("returns null rather than throwing when the window is no longer reachable", () => {
    const popup = { closed: false, get location() { throw new Error("severed"); } };
    expect(sendPopupTo(popup, "https://example.com")).toBeNull();
  });
});

describe("closeOAuthPopup", () => {
  it("closes a window we still hold", () => {
    const close = vi.fn();
    closeOAuthPopup({ closed: false, close });
    expect(close).toHaveBeenCalled();
  });

  it("does nothing for a missing or already closed window", () => {
    const close = vi.fn();
    closeOAuthPopup(null);
    closeOAuthPopup({ closed: true, close });
    expect(close).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ A PROVIDER'S COOP HEADER SEVERS THE OPENER LINK, and close() on a severed
   * window can throw. Letting that escape would break the message handler that
   * calls it, which is the same handler that refreshes the integration list.
   */
  it("swallows a refusal from a severed window", () => {
    const popup = { closed: false, close: () => { throw new Error("severed"); } };
    expect(() => closeOAuthPopup(popup)).not.toThrow();
  });
});
