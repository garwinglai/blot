"use client";

import { useCallback, useMemo, useState } from "react";
import { CursorArrowRaysIcon, RectangleGroupIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";
import AdFlightOverlay from "@/components/features/platform/AdFlightOverlay";
import { COPY_LOCKED_NOTICE, useTutorialGate } from "@/components/features/tutorial/useTutorialGate";
import TutorialGateToast from "@/components/features/tutorial/TutorialGateToast";
import TemplateDemoModal from "@/components/features/tutorial/TemplateDemoModal";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { AD_TEMPLATES, templatesForIndustry, templateImageUrl } from "@/content/adTemplates";
import IndustrySelect from "./IndustrySelect";
import TemplateCard from "./TemplateCard";
import { templateRefPayload } from "./templateRef";

/**
 * Ad templates. Pick a category, then copy an ad into chat.
 *
 * Every frame comes from scripts/gen-ad-templates.mjs, which runs each brief in
 * scripts/template-briefs/ through the same artDirectAd() -> generateImage() pair
 * a campaign build uses. That is what makes the shot name on each card true.
 *
 * Every business in these frames is invented and unnamed. No brandMark is passed,
 * and scripts/template-briefs/casting.mjs keeps made-up company names off labels.
 *
 * A click goes to chat through `setAdToCopy`, the same workspace state a
 * competitor ad uses (see WorkspaceContext for why it is state, not an event),
 * so the `#token` and `@` invariants live only in useChatInput. The panel stays open on a click because the owner is usually
 * comparing layouts.
 */
export default function AdTemplatesTab() {
  const { setAdToCopy } = useWorkspace();
  // Refused while the welcome tutorial holds the composer shut. See useTutorialGate.
  const gate = useTutorialGate();
  const [industry, setIndustry] = useState(null);
  // The clicked template, mid-flight to the composer. Purely visual.
  const [flight, setFlight] = useState(null);
  // The scripted walkthrough of copying one, shown instead of a refusal while
  // the tutorial holds the composer shut.
  const [demoOpen, setDemoOpen] = useState(false);
  const clearFlight = useCallback(() => setFlight(null), []);

  const shown = useMemo(() => templatesForIndustry(industry), [industry]);

  /**
   * The flight is cosmetic, like AdLibraryTab's handleCopyAd. It starts before
   * the attach and nothing depends on it, so a card with no rect (keyboard
   * activation) or reduced motion still copies.
   */
  const copyToChat = useCallback((template, rect) => {
    // While the tutorial locks the composer, show the demo instead. It still
    // returns before the attach, so this is not a way past the lock.
    if (gate.locked) {
      setDemoOpen(true);
      return;
    }
    // ⚠️ Before the flight, so a refused copy never flies to the composer.
    if (gate.block(COPY_LOCKED_NOTICE)) return;
    const stillMoves = typeof window !== "undefined"
      && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (rect && stillMoves) {
      setFlight({
        key: `${template.id}:${Date.now()}`,
        src: templateImageUrl(template.id),
        from: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      });
    }
    setAdToCopy(templateRefPayload(template));
  }, [gate, setAdToCopy]);

  // The library itself is empty — nothing has been generated. Distinct from the
  // case below, where the library has frames but this category has none.
  if (AD_TEMPLATES.length === 0) {
    return (
      <EmptyState
        icon={<RectangleGroupIcon className="h-8 w-8" />}
        title="Templates are on the way"
        description="Layouts you can drop a product and a headline into, so a new ad starts from something that already works. Nothing to show here yet."
      />
    );
  }

  return (
    // The @container sits here, not on CreativesPanel's scroller, which also
    // wraps My creatives and would change that tab's layout.
    <div className="@container px-1">
      {/* Tells the owner they are picking text placement and frame shape, not the
          picture, which becomes their own product. Drawn as the heading on purpose. */}
      <p className="mb-2 text-sm font-medium leading-snug text-ink">
        Templates are used for placement of text and image aspect ratio.
      </p>

      <div className="mb-3 flex items-center justify-between gap-3">
        {/* Styled identically to the Ad Library's instruction line, so both grids
            of clickable ads read as one rule. */}
        <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink">
          <CursorArrowRaysIcon className="h-4 w-4 shrink-0 text-plum" />
          <span className="truncate">Click a template to copy for your product</span>
        </p>

        <IndustrySelect selected={industry} onSelect={setIndustry} />
      </div>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-slate">
          No templates for this category yet.
        </p>
      ) : (
        /* Container queries, not viewport breakpoints, because the panel is
           resizable. The steps match AdLibraryTab's exactly, and templateCopy.test.js
           pins the two together. */
        <div className="columns-1 @min-[360px]:columns-2 @min-[520px]:columns-3 @min-[860px]:columns-4 gap-3">
          {shown.map((template) => (
            <TemplateCard key={template.id} template={template} onCopy={copyToChat} />
          ))}
        </div>
      )}

      <AdFlightOverlay flight={flight} onDone={clearFlight} />
      <TutorialGateToast gate={gate} />
      {/* Only ever raised by a click during the walkthrough. See copyToChat. */}
      <TemplateDemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
