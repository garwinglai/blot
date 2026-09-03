import { describe, it, expect } from "vitest";
import { extractInstagramHandle } from "../extractInstagram";

describe("extractInstagramHandle", () => {
  it("reads an Instagram-native advertiser's profile uri, stripping Meta's _u/ prefix", () => {
    // Shape observed live 2026-09-02: an IG-first advertiser's "page" is an IG profile.
    expect(extractInstagramHandle({ page_profile_uri: "https://www.instagram.com/_u/lisamarienap" }))
      .toBe("lisamarienap");
  });

  it("reads an ad whose destination is an Instagram profile", () => {
    expect(extractInstagramHandle({ link_url: "http://instagram.com/eraserdoctor" }))
      .toBe("eraserdoctor");
  });

  it("returns null for a Facebook page — the common case, 96% of advertisers", () => {
    expect(extractInstagramHandle({ page_profile_uri: "https://www.facebook.com/Qureskincare/" }))
      .toBeNull();
  });

  it("never invents a handle from a Facebook alias", () => {
    // The measured trap: alias-guessing was right 1/10 and produced live links
    // to real but wrong accounts (cerave -> ceraveusa, whatnot -> lisamarienap).
    expect(extractInstagramHandle({ page_profile_uri: "https://www.facebook.com/ceraveusa/" })).toBeNull();
  });

  it("does not mistake a post or reel path for a handle", () => {
    expect(extractInstagramHandle({ link_url: "https://instagram.com/p/Cx123abc/" })).toBeNull();
    expect(extractInstagramHandle({ link_url: "https://www.instagram.com/reel/Cx99/" })).toBeNull();
  });

  it("lowercases, so the same advertiser never lands twice", () => {
    expect(extractInstagramHandle({ link_url: "https://instagram.com/QureSkincare" })).toBe("qureskincare");
  });

  it("tolerates an empty or malformed snapshot", () => {
    expect(extractInstagramHandle()).toBeNull();
    expect(extractInstagramHandle({ link_url: null, page_profile_uri: 42 })).toBeNull();
  });
});
