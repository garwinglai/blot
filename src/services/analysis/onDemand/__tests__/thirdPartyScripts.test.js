import { describe, it, expect } from "vitest";
import { readThirdPartyScripts, thirdPartyLine, registrableDomain } from "../thirdPartyScripts";

const PAGE = "https://www.nomohaus.com/products/ellie-pad";

const page = (...srcs) => srcs.map((s) => `<script src="${s}"></script>`).join("\n");

/**
 * ⚠️ THE GAP THIS CLOSES. Google's audits name FILES, and on Shopify or Wix the owner cannot open
 * any of them — "reduce unused JavaScript in theme.abc123.js" is addressed to nobody. The apps
 * someone installed are the part of a slow page they can switch off, and nothing told Blot which
 * apps those were. The markup was already fetched for the platform fingerprint and already had them.
 */
describe("whose code the page loads", () => {
  it("names the domains of scripts served from somewhere else", () => {
    const found = readThirdPartyScripts(
      page("https://static.klaviyo.com/onsite/js/klaviyo.js", "https://cdn.junip.co/widget.js"),
      PAGE,
    );
    expect(found).toEqual(["junip.co", "klaviyo.com"]);
  });

  /** The site's own files are the half the owner cannot switch off, which is the whole distinction. */
  it("leaves out the page's own scripts, however they are written", () => {
    const found = readThirdPartyScripts(
      page("/assets/theme.js", "theme.js", "https://www.nomohaus.com/a.js", "https://nomohaus.com/b.js"),
      PAGE,
    );
    expect(found).toEqual([]);
  });

  /** Most tag snippets still ship this way, and dropping them would miss the common case. */
  it("reads a protocol-relative source", () => {
    expect(readThirdPartyScripts(page("//cdn.shopify.com/s/files/x.js"), PAGE)).toEqual(["shopify.com"]);
  });

  /** One vendor across four subdomains is one vendor, not four findings. */
  it("collapses a vendor's subdomains into the company", () => {
    const found = readThirdPartyScripts(
      page("https://a.klaviyo.com/1.js", "https://b.klaviyo.com/2.js", "https://static.klaviyo.com/3.js"),
      PAGE,
    );
    expect(found).toEqual(["klaviyo.com"]);
  });

  /** A vendor loading six files is doing more to the page than one loading a single tag. */
  it("puts the heaviest presence first and breaks ties the same way twice", () => {
    const found = readThirdPartyScripts(
      page("https://one.com/a.js", "https://many.com/a.js", "https://many.com/b.js", "https://also.com/a.js"),
      PAGE,
    );
    expect(found).toEqual(["many.com", "also.com", "one.com"]);
  });

  /**
   * ⚠️ THE CAP IS GENEROUS BECAUSE THE SORT FAVOURS PLUMBING. Ordering by file count rewards whoever
   * serves the most files, and that is infrastructure: on nomohaus.com cloudflare, cloudfront,
   * jsdelivr and ds-cdn took four of the original twelve slots — none of them anything the owner
   * chose — while juniphq.com, the review platform doing real conversion work, landed twelfth and was
   * one vendor from being cut. Raised rather than filtering CDNs out, because a list of hosts to
   * ignore is the same hardcoded table this module exists to avoid.
   */
  it("stops before the list becomes a network log", () => {
    const many = page(...Array.from({ length: 30 }, (_, i) => `https://vendor${i}.com/x.js`));
    const found = readThirdPartyScripts(many, PAGE);
    expect(found.length).toBeGreaterThan(12);
    expect(found.length).toBeLessThanOrEqual(20);
  });

  it("says nothing when there is no markup, which is a real answer", () => {
    expect(readThirdPartyScripts(null, PAGE)).toEqual([]);
    expect(readThirdPartyScripts("<html><body>hi</body></html>", PAGE)).toEqual([]);
  });

  /** A scrape can return markup with no URL beside it; that must not throw or drop everything. */
  it("still reads the list when it does not know whose page it is", () => {
    expect(readThirdPartyScripts(page("https://klaviyo.com/x.js"), null)).toEqual(["klaviyo.com"]);
  });

  it("skips a malformed source instead of failing the whole read", () => {
    expect(readThirdPartyScripts(page("https://", "https://klaviyo.com/x.js"), PAGE)).toEqual(["klaviyo.com"]);
  });
});

/**
 * ⚠️ "LAST TWO LABELS" TURNS EVERY BRITISH VENDOR INTO A COMPANY CALLED co.uk, merging unrelated
 * tools into one entry the owner cannot act on.
 */
describe("the company behind a hostname", () => {
  it("keeps the real name under a two-part country suffix", () => {
    expect(registrableDomain("cdn.someshop.co.uk")).toBe("someshop.co.uk");
    expect(registrableDomain("static.tool.com.au")).toBe("tool.com.au");
  });

  it("drops www and the CDN box in front of it", () => {
    expect(registrableDomain("www.klaviyo.com")).toBe("klaviyo.com");
    expect(registrableDomain("d3jf9v8x.cloudfront.net")).toBe("cloudfront.net");
  });
});

/**
 * ⚠️ THE LINE HANDS OVER WHO, NEVER HOW MUCH. The reflex is to append "so tell them to remove the
 * slow one" — a rule, and wrong about half the time: an email tool paying for itself is not a
 * finding. And the milliseconds only ever come from Google's measurement, so a list read off the
 * markup must not imply any.
 */
describe("what the model is handed", () => {
  it("gives the names and says they are things the owner installed", () => {
    const line = thirdPartyLine(["klaviyo.com", "junip.co"]);
    expect(line).toMatch(/klaviyo\.com, junip\.co/);
    expect(line).toMatch(/turn off or delay/i);
  });

  it("refuses to imply a cost it did not measure", () => {
    const line = thirdPartyLine(["klaviyo.com"]);
    expect(line).toMatch(/lists WHO, not what each costs/i);
    expect(line).toMatch(/never assume a tool is slow because it is on this list/i);
    expect(line).not.toMatch(/\d+\s*(ms|s\b)/i);
  });

  /** No list is not an empty heading — a block with nothing under it reads as a failed lookup. */
  it("is absent rather than empty", () => {
    expect(thirdPartyLine([])).toBe("");
    expect(thirdPartyLine(null)).toBe("");
  });
});
