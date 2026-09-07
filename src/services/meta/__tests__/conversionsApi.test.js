import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const logEvent = vi.fn();
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: (...a) => logEvent(...a) }));

const { sendConversion, __test__ } = await import("../conversionsApi");
const { hashEmail, reconstructFbc, PIXEL_ID } = __test__;

const OK = { ok: true, json: async () => ({ events_received: 1 }) };

describe("hashing the email", () => {
  it("normalises before hashing, because Meta matches on the normalised form", () => {
    // Same person, three spellings. A raw hash of any of these misses the match
    // silently — there is no error, the conversion just attributes to nobody.
    const a = hashEmail("Garwing@Blot.dev");
    expect(hashEmail(" garwing@blot.dev ")).toBe(a);
    expect(hashEmail("garwing@blot.dev")).toBe(a);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns null rather than hashing nothing", () => {
    // A sha256 of "" is a perfectly valid-looking hash that matches no human.
    for (const v of [null, undefined, "", "   ", 42]) expect(hashEmail(v)).toBeNull();
  });
});

describe("the fbc fallback", () => {
  it("builds Meta's documented shape from a click id we captured ourselves", () => {
    expect(reconstructFbc("IwAR123", 1725580800000)).toBe("fb.1.1725580800000.IwAR123");
  });

  it("is absent, not empty, when there was no click id", () => {
    expect(reconstructFbc(null, 123)).toBeNull();
  });
});

describe("sending a conversion", () => {
  const base = { eventName: "Lead", eventId: "user-123", email: "a@b.com" };

  beforeEach(() => {
    logEvent.mockClear();
    logEvent.mockImplementation(async () => {});
    process.env.META_CAPI_ACCESS_TOKEN = "tok";
    global.fetch = vi.fn(async () => OK);
  });
  afterEach(() => { delete process.env.META_CAPI_ACCESS_TOKEN; });

  it("posts to the same pixel the browser uses, so the ad set keeps optimising", () => {
    // A second pixel here would split the campaign's LEAD signal in half.
    expect(PIXEL_ID).toBe("1111146234549821");
  });

  it("never sends a raw email address", async () => {
    await sendConversion(base);
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(JSON.stringify(body)).not.toContain("a@b.com");
    expect(body.data[0].user_data.em[0]).toBe(hashEmail("a@b.com"));
  });

  it("carries the dedup key Meta collapses duplicates on", async () => {
    await sendConversion(base);
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.data[0].event_id).toBe("user-123");
  });

  it("prefers the real _fbc cookie over the one we would rebuild", async () => {
    await sendConversion({
      ...base,
      cookies: { fbc: "fb.1.999.real" },
      attribution: { last: { fbclid: "guessed", at: 111 } },
    });
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.data[0].user_data.fbc).toBe("fb.1.999.real");
  });

  it("falls back to our own attribution when the cookie crossed a browser boundary", async () => {
    // The email confirmation path: the account is created in whatever browser
    // opened the inbox, which may never have seen the ad click.
    await sendConversion({ ...base, cookies: {}, attribution: { last: { fbclid: "abc", at: 111 } } });
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.data[0].user_data.fbc).toBe("fb.1.111.abc");
  });

  /**
   * ⚠️ A LEAKED test_event_code SENDS REAL SIGNUPS TO THE TEST TAB, where they
   * are excluded from the dataset — the campaign would look like it stopped
   * converting entirely. It has to be absent unless a verification script asks
   * for it by hand, which is why it is a parameter and not an env var.
   */
  it("carries no test code unless one is passed", async () => {
    await sendConversion(base);
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body).not.toHaveProperty("test_event_code");
  });

  it("puts a test code at the top level, beside data, where Meta reads it", async () => {
    await sendConversion({ ...base, testEventCode: "TEST10897" });
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.test_event_code).toBe("TEST10897");
    expect(body.data[0]).not.toHaveProperty("test_event_code");
  });

  /**
   * ⚠️ WITHOUT THIS ROW, SILENCE IS AMBIGUOUS. No log line would mean either "it
   * worked" or "the code never ran", and those need opposite responses. This is
   * what makes "did we tell Meta about this signup" answerable without opening
   * Events Manager.
   */
  it("records the successful send, not just the failures", async () => {
    await sendConversion({ ...base, cookies: { fbp: "fb.1.1.x" }, userId: "u1" });
    const row = logEvent.mock.calls[0][0];
    expect(row).toMatchObject({ level: "info", eventType: "capi.sent", userId: "u1" });
    expect(row.context.event_id).toBe("user-123");
  });

  it("logs which identifiers went, never their values", async () => {
    // `em` is a hashed address and fbp/fbc identify a browser. The names say how
    // strong the match was; the values have no business in a log table.
    await sendConversion({ ...base, cookies: { fbp: "fb.1.1.BROWSERID" }, clientIp: "203.0.113.7" });
    const row = logEvent.mock.calls[0][0];
    expect(row.context.identifiers).toEqual(
      expect.arrayContaining(["em", "fbp", "client_ip_address"])
    );
    const serialized = JSON.stringify(row.context);
    expect(serialized).not.toContain("BROWSERID");
    expect(serialized).not.toContain("203.0.113.7");
    expect(serialized).not.toContain(hashEmail("a@b.com"));
  });

  it("says when the click id was rebuilt rather than read from a cookie", async () => {
    // A run of these means real _fbc cookies stopped arriving, which is an
    // attribution problem that would otherwise only show up as worse results.
    await sendConversion({ ...base, cookies: {}, attribution: { last: { fbclid: "abc", at: 1 } } });
    expect(logEvent.mock.calls[0][0].context.reconstructed_fbc).toBe(true);

    logEvent.mockClear();
    await sendConversion({ ...base, cookies: { fbc: "fb.1.9.real" } });
    expect(logEvent.mock.calls[0][0].context.reconstructed_fbc).toBe(false);
  });

  it("does not double-log when Meta records nothing", async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ events_received: 0 }) }));
    await sendConversion(base);
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent.mock.calls[0][0].eventType).toBe("capi.not_received");
  });

  it("omits fields it does not have rather than sending nulls", async () => {
    await sendConversion({ eventName: "Lead", eventId: "u" });
    const ud = JSON.parse(global.fetch.mock.calls[0][1].body).data[0].user_data;
    for (const k of ["em", "fbp", "fbc", "client_ip_address", "client_user_agent"]) {
      expect(ud).not.toHaveProperty(k);
    }
  });
});

/**
 * ⚠️ THE FAILURE MODE THIS GUARDS IS SILENCE. An expired token makes every POST
 * fail with nothing on screen, and the first symptom is a campaign that looks
 * like it stopped converting. That is worse than the over-count it replaced,
 * because at least a wrong number is visible.
 */
describe("failing loudly enough to be noticed", () => {
  beforeEach(() => {
    logEvent.mockClear();
    logEvent.mockImplementation(async () => {});
    process.env.META_CAPI_ACCESS_TOKEN = "tok";
  });
  afterEach(() => { delete process.env.META_CAPI_ACCESS_TOKEN; });

  it("logs a missing token instead of quietly doing nothing", async () => {
    delete process.env.META_CAPI_ACCESS_TOKEN;
    global.fetch = vi.fn();
    const out = await sendConversion({ eventName: "Lead", eventId: "u" });
    expect(out).toEqual({ ok: false, reason: "no_token" });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(logEvent.mock.calls[0][0].eventType).toBe("capi.token_missing");
  });

  it("logs a rejection at error level", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "bad token" } }) }));
    const out = await sendConversion({ eventName: "Lead", eventId: "u" });
    expect(out.ok).toBe(false);
    expect(logEvent.mock.calls[0][0]).toMatchObject({ level: "error", eventType: "capi.send_failed" });
  });

  it("treats a 200 that recorded nothing as a problem too", async () => {
    // Meta answers 200 with events_received: 0 for a payload it silently drops.
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ events_received: 0 }) }));
    await sendConversion({ eventName: "Lead", eventId: "u" });
    expect(logEvent.mock.calls[0][0].eventType).toBe("capi.not_received");
  });

  it("never throws into the signup it describes", async () => {
    // It is called on the redirect out of account creation. A marketing event is
    // worth strictly less than the signup, so the caller must never see this.
    global.fetch = vi.fn(async () => { throw new Error("network down"); });
    await expect(sendConversion({ eventName: "Lead", eventId: "u" })).resolves.toEqual({
      ok: false, reason: "unreachable",
    });
    expect(logEvent.mock.calls[0][0].eventType).toBe("capi.request_failed");
  });
});
