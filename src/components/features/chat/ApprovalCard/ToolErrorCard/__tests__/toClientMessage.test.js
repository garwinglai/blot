import { describe, it, expect } from "vitest";
import { toClientMessage, getPanelLink } from "../ToolErrorCard";

describe("toClientMessage — client-facing, actionable, never dev-talk", () => {
  it("never leaks the raw developer string (no UUIDs, [MENTIONS], schema terms)", () => {
    const raw = 'No product matching "066806ab-54ab" [MENTIONS]. invalid input syntax for uuid';
    const msg = toClientMessage(raw);
    expect(msg).not.toMatch(/uuid|MENTIONS|syntax|066806ab/i);
  });

  describe("transient → try again", () => {
    it("rate limit", () => {
      expect(toClientMessage("429 too many requests")).toMatch(/busy moment|try again/i);
    });
    it("timeout", () => {
      expect(toClientMessage("request timed out")).toMatch(/too long|try again/i);
    });
    it("network", () => {
      expect(toClientMessage("fetch failed ECONNRESET")).toMatch(/reach that service|try again/i);
    });
  });

  describe("user-fixable → specific next step", () => {
    it("product not found → re-tag with @ (the exact dogfood error)", () => {
      const msg = toClientMessage('No product matching "mentioned-product-id". Ask the user to clarify.');
      expect(msg).toMatch(/re-?tag it with @/i);
    });
    it("guessed a wrong product id → re-tag with @ (the 'No product with id' variant)", () => {
      // consult_product_catalog's exact string when the model guesses an id
      // (an asset id or a stale one) because the product wasn't re-@-mentioned.
      const raw =
        'No product with id "db15a5d7-e795-4493-a948-81aa9e674e75". This may be an asset id, not a product id — product ids come from the [MENTIONS] block\'s product_id lines or the [ACTIVE PRODUCT] block.';
      const msg = toClientMessage(raw);
      expect(msg).toMatch(/re-?tag it with @/i);
      expect(msg).not.toMatch(/db15a5d7|MENTIONS|asset id/i);
    });
    it("missing budget → name a budget", () => {
      expect(toClientMessage("budget is required, none named")).toMatch(/need a budget|tell me a .*amount/i);
    });
    it("draft plan already exists → new chat or edit", () => {
      expect(toClientMessage("A draft plan already exists in this conversation. Use propose_plan_edit."))
        .toMatch(/already have a draft plan/i);
    });
    it("angles not locked → lock angles first", () => {
      expect(toClientMessage("angles_not_locked")).toMatch(/lock in the angles/i);
    });
    it("no focused ad → click an ad", () => {
      expect(toClientMessage("no_focused_ad")).toMatch(/click the ad/i);
    });
    it("stale worklist item → reanalyze", () => {
      expect(toClientMessage("Couldn't find that item — it may have aged out. Reanalyze to refresh."))
        .toMatch(/out of date|reanalyze/i);
    });
  });

  describe("our fault → route to Report a bug", () => {
    it("auth failure → refresh + report", () => {
      const msg = toClientMessage("Authentication required");
      expect(msg).toMatch(/refresh the page/i);
      expect(msg).toMatch(/report a bug/i);
    });
    it("db failure → report a bug", () => {
      const msg = toClientMessage("Failed to save plan: connection reset");
      expect(msg).toMatch(/broke on my end/i);
      expect(msg).toMatch(/report a bug/i);
    });
    it("image generation failure → retry then report", () => {
      expect(toClientMessage("couldn't generate that image")).toMatch(/report a bug/i);
    });
  });

  describe("unknown → try again, escalate", () => {
    it("uncategorized error escalates to Report a bug (no dead end)", () => {
      const msg = toClientMessage("some entirely novel failure mode");
      expect(msg).toMatch(/try again/i);
      expect(msg).toMatch(/report a bug/i);
    });
  });

  describe("getPanelLink still routes integration errors to a panel (unchanged)", () => {
    it("meta not connected → integrations", () => {
      expect(getPanelLink("Meta not connected")).toMatchObject({ panel: "integrations" });
    });
    it("no products → products panel", () => {
      expect(getPanelLink("no products found")).toMatchObject({ panel: "products" });
    });
    it("ordinary error → no panel link (falls to the card)", () => {
      expect(getPanelLink("angles_not_locked")).toBeNull();
    });
  });
});
