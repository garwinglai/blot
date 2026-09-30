import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import { ReadOnlyFields } from "@/components/ui";
import BusinessContextSection from "@/components/features/brand/BusinessContextSection/BusinessContextSection";
import VoiceTab from "@/components/features/settings/BrandKitSection/VoiceTab";
import AvatarTab from "@/components/features/settings/BrandKitSection/AvatarTab";
import { useLeadBrandKit } from "@/hooks/onboarding/useLeadBrandKit";

/**
 * ⚠️ The real components, rendered, not the source files read. "Nothing on
 * /start is editable" is a guarantee about what reaches a browser, and a test
 * that greps for the word `readOnly` passes just as happily when the provider
 * has been unwrapped from around the sections. renderToStaticMarkup is enough:
 * these are the same shared files Settings uses, so the thing under test is
 * whether the context actually reaches them.
 *
 * No jsdom: this repo renders React to a string for tests like this rather
 * than standing up a DOM — see project_ui_input_label_association.
 */
const business = {
  business_name: "Apple",
  business_description: "Consumer electronics.",
  industry: "Electronics & Gadgets",
  source_url: "https://apple.com",
};

const brandKit = {
  business,
  updateBusiness: () => {},
  brandVoiceExamples: ["The longest battery life in an iPhone."],
  updateBrandVoiceExamples: () => {},
  positioningNotes: "",
  updatePositioningNotes: () => {},
  restrictedTopics: [],
  updateRestrictedTopics: () => {},
  tagline: "Think different.",
  updateTagline: () => {},
  valueProps: ["All-day battery"],
  updateValueProps: () => {},
  voice: [],
  colors: [],
};

const render = (node, { readOnly }) =>
  renderToStaticMarkup(readOnly ? h(ReadOnlyFields, null, node) : node);

const businessSection = (opts) =>
  render(h(BusinessContextSection, { business, onUpdate: () => {}, hideAddress: true }), opts);

const voice = (opts) => render(h(VoiceTab, { brandKit }), opts);
const sells = (opts) => render(h(AvatarTab, { brandKit }), opts);

describe("the brand kit at /start takes no edits", () => {
  it("marks every text field read-only", () => {
    const html = businessSection({ readOnly: true });
    // Both primitives, so neither can be the one that was missed.
    expect(html).toMatch(/<input[^>]*readOnly/i);
    expect(html).toMatch(/<textarea[^>]*readOnly/i);
    expect(html).toContain("Apple");
    expect(html).toContain("Consumer electronics.");
  });

  it("still shows the values, because reading them is the point", () => {
    // ⚠️ Not `disabled`: that greys the answer to 50% and drops it out of the
    // tab order, on a panel whose whole job is to be read. See ReadOnlyFields.
    //
    // ⚠️ Matched as an attribute, not a substring: `disabled:opacity-50` is a
    // Tailwind class on every one of these fields, so looking for "disabled="
    // would pass on markup that genuinely is disabled.
    expect(businessSection({ readOnly: true })).not.toMatch(/<(input|textarea)[^>]*\sdisabled[=>\s]/i);
  });

  it("leaves Settings alone: no provider, no read-only", () => {
    expect(businessSection({ readOnly: false })).not.toMatch(/readonly/i);
  });

  it("hides the composers and the remove crosses on the voice fields", () => {
    const locked = voice({ readOnly: true });
    const open = voice({ readOnly: false });
    // The example itself survives; the controls around it do not.
    expect(locked).toContain("The longest battery life in an iPhone.");
    expect(locked).not.toContain("Remove example");
    expect(locked).not.toContain(">Add<");
    // And all three are present when nothing is wrapping it.
    expect(open).toContain("Remove example");
    expect(open).toContain(">Add<");
  });

  it("shows what they sell without the add box or the remove crosses", () => {
    const locked = sells({ readOnly: true });
    expect(locked).toContain("Think different.");
    expect(locked).toContain("All-day battery");
    expect(locked).toMatch(/<input[^>]*readOnly/i);
    expect(locked).not.toContain("Remove All-day battery");
    expect(locked).not.toContain(">Add<");
    expect(sells({ readOnly: false })).toContain(">Add<");
  });

  it("does not let the industry picker open", () => {
    const locked = businessSection({ readOnly: true });
    expect(locked).toContain("Electronics &amp; Gadgets");
    expect(locked).toContain('aria-disabled="true"');
  });
});

/**
 * ⚠️ The second half of the guarantee: the fields refusing an edit is what a
 * person sees, the updaters being no-ops is what stops a write. Either one
 * alone leaves a hole — a live updater under a read-only field would fire the
 * moment anything else called it, and a no-op under a live field silently
 * discards what somebody typed.
 */
describe("useLeadBrandKit in read-only mode writes nothing", () => {
  it("never calls patchLead, whichever updater is used", () => {
    let calls = 0;
    const lead = { brand: { analysis: { business_name: "Apple" }, feedstock: {} } };
    // The hook is only hooks-of-hooks around useState/useCallback, so rendering
    // a probe component is the cheapest honest way to get at what it returns.
    let kit;
    function Probe() {
      kit = useLeadBrandKit({ lead, patchLead: () => { calls += 1; }, readOnly: true });
      return null;
    }
    renderToStaticMarkup(h(Probe));

    kit.updateBusiness({ business_name: "Not Apple" });
    kit.updateTagline("invented");
    kit.updateValueProps(["invented"]);
    kit.updatePositioningNotes("invented");
    kit.updateBrandVoiceExamples(["invented"]);
    expect(calls).toBe(0);
    expect(kit.saveStatus).toBe("saved");
  });
});
