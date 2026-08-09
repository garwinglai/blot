import { describe, it, expect } from "vitest";
import { signInPath } from "../signInPath";

describe("signInPath", () => {
  it("is a bare / when there is nothing to carry", () => {
    expect(signInPath()).toBe("/");
    expect(signInPath("/home")).toBe("/");
    expect(signInPath("/")).toBe("/");
  });

  it("carries the page the user was trying to reach", () => {
    expect(signInPath("/ads/campaign/123")).toBe("/?next=%2Fads%2Fcampaign%2F123");
  });

  it("keeps the query string on the destination", () => {
    expect(signInPath("/home?panel=settings")).toBe("/?next=%2Fhome%3Fpanel%3Dsettings");
  });

  it("carries the reason on its own", () => {
    expect(signInPath(null, "session_expired")).toBe("/?error=session_expired");
  });

  it("carries destination and reason together", () => {
    expect(signInPath("/brand", "email_not_confirmed")).toBe(
      "/?next=%2Fbrand&error=email_not_confirmed"
    );
  });
});
