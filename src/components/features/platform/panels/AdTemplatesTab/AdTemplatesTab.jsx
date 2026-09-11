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
 * Ad templates — pick a category, pick the ads you like.
 *
 * ⚠️ EVERY FRAME HERE WAS MADE BY THE PRODUCTION ART DIRECTOR, which is what
 * makes the shot name on each card true rather than decorative. The briefs live
 * in scripts/template-briefs/ and each one names a real register out of
 * businessTypeRegisters.js; gen-ad-templates.mjs runs brief -> artDirectAd() ->
 * generateImage(), the same pair of calls a campaign build makes. A swipe file
 * scraped off the Ad Library would look similar and prove nothing about what
 * happens when this owner picks one.
 *
 * ⚠️ EVERY BUSINESS BEHIND THESE FRAMES IS INVENTED, AND NONE OF THEM IS NAMED.
 * No brandMark is ever passed, no register that would need an invented review or
 * an invented credential is ever assigned, and the casting rules in
 * scripts/template-briefs/casting.mjs exist to keep a made-up company name off a
 * label. The cards carry a headline and a call to action, which are claims about
 * a category rather than about a company.
 *
 * ⚠️ A CLICK GOES STRAIGHT TO CHAT, THROUGH THE SAME DOOR A COMPETITOR AD USES.
 * `setAdToCopy` is workspace state that WAITS to be read — see WorkspaceContext
 * for why it is not an event and not panelData — and useChatInput's effect picks
 * it up, attaches the reference, and writes the ask. Reusing that path rather
 * than inventing a second one is what keeps the `#token` and `@` invariants in
 * one file; see the effect there before changing any wording.
 *
 * ⚠️ THE PANEL DOES NOT CLOSE ON A CLICK, and that is deliberate. Copying one
 * template is rarely the end of the errand — the owner is comparing layouts —
 * and a panel that vanishes on the first pick makes them reopen it and find
 * their place again. The composer is visible beside it; the thumbnail landing
 * there is the confirmation.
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
   * ⚠️ THE FLIGHT IS COSMETIC AND MUST STAY THAT WAY — the same contract
   * AdLibraryTab's handleCopyAd holds. It is started BEFORE the attach and
   * depends on nothing it returns, so a card that never laid out (keyboard
   * activation, hence no rect) or a reader who asked for less motion simply gets
   * the result without the picture of it.
   */
  const copyToChat = useCallback((template, rect) => {
    /**
     * ⚠️ THE WALKTHROUGH GETS A DEMO INSTEAD OF A REFUSAL, AND THAT IS THE WHOLE
     * CHANGE HERE. The Ad templates step tells the owner this is the fastest way
     * to a good ad, every card in front of them says "Copy this template", and
     * the composer is locked until the tour ends — so the most persuasive thing
     * in the panel answered with a notice about why it cannot happen yet. Showing
     * them the flow costs nothing and is the argument for the feature.
     *
     * ⚠️ IT STILL RETURNS BEFORE THE ATTACH. The composer genuinely cannot take
     * the template yet, so this is a different answer to the same refusal, not a
     * way past it. See TemplateDemoModal.
     */
    if (gate.locked) {
      setDemoOpen(true);
      return;
    }
    // ⚠️ BEFORE THE FLIGHT, NOT AFTER. Flying the template to a composer that
    // will refuse it is the confusing half of the bug on its own.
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
    // ⚠️ THE @container GOES HERE, NOT ON THE PANEL'S SCROLLER. CreativesPanel's
    // scroll box wraps this tab AND My creatives, and turning it into a
    // containment context would silently change the layout rules of a tab this
    // change has nothing to do with. The grid only needs its own width.
    <div className="@container px-1">
      {/* ⚠️ THIS SENTENCE EXISTS TO PREVENT ONE WRONG READING: that an owner is
          picking a PICTURE. They are picking where the text sits and what shape
          the frame is, and the picture becomes their own product. Without that
          said plainly, a skincare brand scrolls past the bedding frames because
          the bedding is not theirs, and the whole library reads as a gallery of
          other people's ads.

          ⚠️ AND IT IS DRAWN AS THE HEADING, NOT AS FINE PRINT. At 13px slate it
          sat under a wall of full-colour creative and under two rows of filled
          category chips, which is to say the one line that stops the wrong
          reading was the least visible thing on the panel. Ink, sm, and first.

          Plain language, no jargon: "register", "layout rotation" and "art
          direction" are our words for this and none of them belong on screen. */}
      <p className="mb-2 text-sm font-medium leading-snug text-ink">
        Templates are used for placement of text and image aspect ratio.
      </p>

      {/* ⚠️ THE PICKER RIDES THE INSTRUCTION'S LINE. It was a wrapped row of
          thirteen chips owning two lines directly under the copy, so the filter
          read louder than the point. Sharing one row costs nothing — the
          instruction is short and the select is one control — and it puts the
          only two pieces of chrome the grid needs on a single baseline. */}
      <div className="mb-3 flex items-center justify-between gap-3">
        {/* ⚠️ DRAWN AS AN INSTRUCTION, NOT A CAPTION — the same treatment and the
            same finding as the Ad Library's line. At 11px slate above a wall of
            full-colour creative the sentence sat below the threshold anyone
            reads, so the panel's only affordance hint was decorative. The cursor
            glyph carries it. Kept identical to the Ad Library's on purpose: two
            grids of clickable ads that explain themselves differently read as two
            different rules to learn. */}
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
        /* ⚠️ CONTAINER QUERIES, NOT VIEWPORT BREAKPOINTS. This read
           `columns-2 lg:columns-3`, and `lg:` measures the WINDOW — which says
           nothing about a panel the owner can drag between a 360px floor and 80%
           of the workspace. At the default width (DEFAULT_PANEL_PCT, three
           fifths of the shell) that ladder sat at three columns while the Ad Library
           beside it showed four, because that grid was already measuring itself.

           ⚠️ THE STEPS MATCH AdLibraryTab's EXACTLY, and a test pins the two
           together. Two walls of clickable ads in one panel that reflow at
           different widths read as a bug in whichever one the eye lands on
           second. */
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
