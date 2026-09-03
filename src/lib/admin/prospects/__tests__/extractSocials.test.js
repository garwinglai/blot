import { describe, it, expect } from "vitest";
import { extractSocials } from "../extractSocials";

describe("extractSocials", () => {
  it("reads real profile links out of a footer", () => {
    const html = `<footer>
      <a href="https://www.instagram.com/evolve_medspa/">IG</a>
      <a href="https://www.tiktok.com/@evolvemedspa">TT</a>
      <a href="https://www.linkedin.com/company/evolve-med-spa/">LI</a>
    </footer>`;
    expect(extractSocials(html)).toEqual({
      instagram: "evolve_medspa", tiktok: "evolvemedspa", linkedin: "company/evolve-med-spa",
    });
  });

  it("⚠️ ignores share buttons, which sit in the same footer as real links", () => {
    // Seen on most sites. These are "share this page", not the company profile.
    const html = `
      <a href="https://www.linkedin.com/sharing/share-offsite/?url=https://acme.com">Share</a>
      <a href="https://www.linkedin.com/shareArticle?mini=true&url=https://acme.com">Share</a>
      <a href="https://www.tiktok.com/share/video/123">Share</a>`;
    expect(extractSocials(html)).toEqual({ instagram: null, tiktok: null, linkedin: null });
  });

  it("⚠️ ignores Facebook widget assets served from instagram.com", () => {
    // This produced the handle "rsrc.php" on 2 of 14 real sites.
    const html = `<script src="https://www.instagram.com/rsrc.php/v3/yE/r/abc.js"></script>`;
    expect(extractSocials(html).instagram).toBeNull();
  });

  it("ignores post, reel and explore urls, which are content not profiles", () => {
    const html = `
      <a href="https://instagram.com/p/Cx123abc/">post</a>
      <a href="https://www.instagram.com/reel/Cx99/">reel</a>
      <a href="https://www.instagram.com/explore/tags/medspa/">tag</a>`;
    expect(extractSocials(html).instagram).toBeNull();
  });

  it("keeps a real profile that appears after share buttons", () => {
    const html = `
      <a href="https://www.linkedin.com/shareArticle?mini=true">Share</a>
      <a href="https://www.linkedin.com/company/boulevard/">Us</a>`;
    expect(extractSocials(html).linkedin).toBe("company/boulevard");
  });

  it("keeps the profile KIND, so the link is rebuilt without guessing", () => {
    // A solo practitioner links /in/, a firm links /company/. Storing the slug
    // alone would make one of the two url shapes wrong.
    expect(extractSocials(`<a href="https://linkedin.com/in/dr-zach-willis">x</a>`).linkedin)
      .toBe("in/dr-zach-willis");
  });

  it("handles protocol-relative and regional hosts", () => {
    expect(extractSocials(`<a href="//www.instagram.com/qureskincare">x</a>`).instagram).toBe("qureskincare");
    expect(extractSocials(`<a href="https://uk.linkedin.com/company/acme">x</a>`).linkedin).toBe("company/acme");
  });

  it("rejects an all-digit handle, which is an id in a tracking url", () => {
    expect(extractSocials(`<a href="https://instagram.com/12345678">x</a>`).instagram).toBeNull();
  });

  it("lowercases handles so the same business never lands twice", () => {
    expect(extractSocials(`<a href="https://instagram.com/QureSkincare">x</a>`).instagram).toBe("qureskincare");
  });

  it("survives empty or non-string input", () => {
    expect(extractSocials()).toEqual({ instagram: null, tiktok: null, linkedin: null });
    expect(extractSocials(null)).toEqual({ instagram: null, tiktok: null, linkedin: null });
  });
});
