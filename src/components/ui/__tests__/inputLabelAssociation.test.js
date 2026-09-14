import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Input from "../Input/Input";
import TextArea from "../TextArea/TextArea";

/**
 * The label has to be bound to the field, not merely next to it, so a screen
 * reader and a label click both reach it.
 *
 * ⚠️ There is no jsdom or @testing-library in this project, so this renders
 * with `react-dom/server`'s renderToStaticMarkup and asserts on the markup.
 * `useId` is supported during server rendering, so the generated ids are real.
 *
 * Both primitives are asserted together since they are the same component
 * wearing different tags.
 */

/** `for="x"` and `id="x"` present and equal. Returns the id, or null. */
function boundId(html, tag) {
  const forAttr = html.match(/<label[^>]*\bfor="([^"]+)"/)?.[1];
  const idAttr = html.match(new RegExp(`<${tag}[^>]*\\bid="([^"]+)"`))?.[1];
  return forAttr && idAttr && forAttr === idAttr ? forAttr : null;
}

describe.each([
  ["Input", Input, "input"],
  ["TextArea", TextArea, "textarea"],
])("%s label association", (name, Component, tag) => {
  it("binds the label to the field by a matching id", () => {
    const html = renderToStaticMarkup(createElement(Component, { label: "Phone" }));
    expect(boundId(html, tag), `${name} label is not bound to its field`).toBeTruthy();
    expect(html).toContain(">Phone</label>");
  });

  it("lets a caller supply their own id", () => {
    const html = renderToStaticMarkup(createElement(Component, { label: "Phone", id: "my-field" }));
    expect(boundId(html, tag)).toBe("my-field");
  });

  it("gives two fields on one page different ids", () => {
    const html = renderToStaticMarkup(
      createElement("form", null, [
        createElement(Component, { label: "First", key: "a" }),
        createElement(Component, { label: "Last", key: "b" }),
      ]),
    );
    const ids = [...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0], "two fields collided on one id").not.toBe(ids[1]);
  });

  /** A call site with no label must render exactly as before: no stray id or label. */
  it("changes nothing for a call site that passes no label", () => {
    const html = renderToStaticMarkup(createElement(Component, { placeholder: "Email" }));
    expect(html).not.toContain("<label");
    expect(html, "an id appeared on a field that never had one").not.toMatch(/\bid="/);
  });

  it("still honours an explicit id when there is no label", () => {
    const html = renderToStaticMarkup(createElement(Component, { id: "kept" }));
    expect(html).toContain('id="kept"');
  });

  /**
   * A red border was the whole error signal: invisible to a screen reader and to
   * anyone who cannot separate the colours. The message has to be tied to the
   * field so it is announced on focus rather than orphaned.
   */
  it("announces an error instead of only colouring the border", () => {
    const html = renderToStaticMarkup(createElement(Component, { label: "Email", error: "Bad address" }));
    const describedBy = html.match(new RegExp(`<${tag}[^>]*aria-describedby="([^"]+)"`))?.[1];
    expect(describedBy, "error is not linked to the field").toBeTruthy();
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toMatch(new RegExp(`<${tag}[^>]*aria-invalid="true"`));
  });

  it("marks no error state on a clean field", () => {
    const html = renderToStaticMarkup(createElement(Component, { label: "Email" }));
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("aria-describedby");
  });
});
