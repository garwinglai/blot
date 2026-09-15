import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ActionTab from "../ActionTab";

vi.mock("@/contexts/WorkspaceContext", () => ({ useWorkspace: () => ({ openPanel: () => {} }) }));
const { default: PanelLinkButton } = await import("../PanelLinkButton");

// A panel button and a reply tab side by side are equal choices, so they are the same row.
describe("PanelLinkButton", () => {
  it("renders exactly the reply tab's row, never stale", () => {
    const panel = renderToStaticMarkup(h(PanelLinkButton, { panel: "products", panelData: { searchQuery: "Blot" } }, "Add product website link"));
    const tab = renderToStaticMarkup(h(ActionTab, { label: "Add product website link", onClick: () => {} }));
    expect(panel).toBe(tab);
    expect(panel).not.toMatch(/disabled=""/);
  });
});
