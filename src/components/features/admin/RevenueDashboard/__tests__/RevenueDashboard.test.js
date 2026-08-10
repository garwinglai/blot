import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RevenueDashboard from "../RevenueDashboard";

// createElement rather than JSX: vitest only collects *.test.js, and esbuild
// does not run the JSX loader on a .js file.

const totals = { revenue: 956, cogs: 189.34, profit: 766.66, margin: 0.8019 };

const user = {
  user_id: "9f1e3e8e-807c-4bec-8678-4d1339812bd1",
  email: "team@blot.dev",
  business: "Blot Studios LLC",
  plan: "pro",
  subBalance: 0,
  creditBalance: 124191,
  net: 956,
  cogs: 189.34,
  profit: 766.66,
  margin: 0.8019,
};

const render = (users) =>
  renderToStaticMarkup(createElement(RevenueDashboard, { totals, users }));

describe("RevenueDashboard", () => {
  it("shows the two credit pools separately rather than as one total", () => {
    const html = render([user]);
    expect(html).toContain(">Sub balance<");
    expect(html).toContain(">Credit balance<");
    expect(html).toContain("124,191");
    // The old single column summed them; 124,191 + 0 collided, so assert the
    // sum of a DIFFERENT pair can't be what's rendered.
    const both = render([{ ...user, subBalance: 500, creditBalance: 1200 }]);
    expect(both).toContain("500");
    expect(both).toContain("1,200");
    expect(both).not.toContain("1,700");
  });

  it("sizes columns to content: no fixed layout and no forced minimum width", () => {
    const html = render([user]);
    expect(html).not.toContain("table-fixed");
    expect(html).not.toContain("<colgroup");
    expect(html).not.toMatch(/min-w-\[\d+px\]/);
  });

  it("keeps every row on one line", () => {
    const html = render([user]);
    // Each numeric cell must refuse to wrap...
    expect(html.match(/whitespace-nowrap/g).length).toBeGreaterThanOrEqual(9);
    // ...and the two free-text columns truncate instead of growing the row.
    expect(html).toContain("w-full max-w-0 truncate"); // email absorbs the slack
    expect(html).toContain("max-w-[220px] truncate"); // business is capped
  });

  it("renders one cell per column", () => {
    const html = render([user]);
    // `<th[^>]*>` would also match `<thead ...>`, so require a delimiter.
    const headers = html.match(/<th[\s>]/g) || [];
    const bodyRow = html.split("<tbody>")[1] || "";
    const cells = bodyRow.match(/<td[\s>]/g) || [];
    expect(headers).toHaveLength(9);
    expect(cells).toHaveLength(9);
  });

  it("keeps the full value in title when text is truncated", () => {
    const long = { ...user, email: "an.extremely.long.address@some-very-long-domain.example.com" };
    expect(render([long])).toContain(`title="${long.email}"`);
  });

  it("falls back to a dash for a user with no business, not to a person's name", () => {
    const html = render([{ ...user, business: null }]);
    expect(html).toContain("—");
  });

  it("falls back to a short uuid when the profile row is missing an email", () => {
    const html = render([{ ...user, email: null }]);
    expect(html).toContain("9f1e3e8e");
    expect(html).toContain(`title="${user.user_id}"`);
  });

  it("renders the empty state across the full width", () => {
    const html = render([]);
    expect(html).toContain("No activity yet.");
    expect(html).toMatch(/colspan="9"/i); // React emits the camelCase attribute
  });
});
