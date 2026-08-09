import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { referralFromHeader } from "../resend";

// The display name is USER-SUPPLIED (their brand kit business name), so this
// header is an injection surface: a newline splits it into extra headers, and a
// stray quote or comma splits one address into two malformed ones.
describe("referralFromHeader", () => {
  const original = process.env.RESEND_FROM_EMAIL;
  beforeEach(() => { process.env.RESEND_FROM_EMAIL = "Blot <invites@blot.dev>"; });
  afterEach(() => { process.env.RESEND_FROM_EMAIL = original; });

  it("sends on our verified address while showing the sender's business", () => {
    expect(referralFromHeader("Acme Coffee")).toBe('"Acme Coffee (via Blot)" <invites@blot.dev>');
  });

  it("falls back to the plain Blot sender when there is no name", () => {
    expect(referralFromHeader("")).toBe("Blot <invites@blot.dev>");
    expect(referralFromHeader(null)).toBe("Blot <invites@blot.dev>");
  });

  it("strips CRLF so a name cannot inject extra headers", () => {
    const header = referralFromHeader("Acme\r\nBcc: victim@example.com");
    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toBe('"Acme Bcc: victim@example.com (via Blot)" <invites@blot.dev>');
  });

  it("strips quotes, commas and angle brackets that would break the address", () => {
    expect(referralFromHeader('Ac"me, <evil@x.com>')).toBe('"Ac me evil@x.com (via Blot)" <invites@blot.dev>');
  });

  it("caps a very long name so the header stays sane", () => {
    const header = referralFromHeader("A".repeat(200));
    expect(header).toBe(`"${"A".repeat(60)} (via Blot)" <invites@blot.dev>`);
  });

  it("reuses the bare address when RESEND_FROM_EMAIL has no display name", () => {
    process.env.RESEND_FROM_EMAIL = "invites@blot.dev";
    expect(referralFromHeader("Acme")).toBe('"Acme (via Blot)" <invites@blot.dev>');
  });

  it("returns the configured sender untouched when a name is only punctuation", () => {
    expect(referralFromHeader('",<>')).toBe("Blot <invites@blot.dev>");
  });
});
