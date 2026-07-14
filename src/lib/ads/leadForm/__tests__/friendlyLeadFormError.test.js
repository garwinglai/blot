import { describe, it, expect } from "vitest";
import { friendlyLeadFormError } from "../friendlyLeadFormError";

describe("friendlyLeadFormError", () => {
  it("explains the thank_you_page[title] rejection in plain words", () => {
    const msg = friendlyLeadFormError("(#100) The parameter thank_you_page[title] is required.");
    expect(msg).toMatch(/thank-you/i);
    expect(msg).not.toMatch(/#100|parameter/);
  });

  it("explains a rejected privacy policy link", () => {
    expect(friendlyLeadFormError("Invalid privacy_policy url")).toMatch(/privacy/i);
  });

  it("points a permission error at reconnecting the Page", () => {
    expect(friendlyLeadFormError("(#200) does not have permission")).toMatch(/permission|reconnect/i);
  });

  it("routes an unknown error to Report a bug", () => {
    const msg = friendlyLeadFormError("some internal explosion nobody mapped");
    expect(msg).toMatch(/report a bug/i);
  });

  it("treats throttling as transient", () => {
    expect(friendlyLeadFormError("rate limit exceeded")).toMatch(/busy|try/i);
  });
});
