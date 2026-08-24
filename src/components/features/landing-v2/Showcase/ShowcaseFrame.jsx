"use client";

import { motion } from "framer-motion";
import ShowcaseChat from "./ShowcaseChat";
import AnalyzePanel from "./panels/AnalyzePanel";
import CampaignPanel from "./panels/CampaignPanel";
import ResearchPanelShowcase from "./panels/ResearchPanel";
import CanvasPanel from "./panels/CanvasPanel";

const PANELS = {
  analyze: AnalyzePanel,
  campaign: CampaignPanel,
  research: ResearchPanelShowcase,
  canvas: CanvasPanel,
};

// The workspace, exactly as WorkspaceShell builds it: TWO rounded cards with a
// gutter between them, panel on the LEFT and chat on the RIGHT, sitting on a
// sunken surface. Not one card split by a divider — the real shell has a
// draggable gutter there and the two-card reading is what makes the panel feel
// like something you can close.
//
// ⚠️ THE FRAME NEVER MOVES. Its size, its proportions and its corner radius are
// identical on all four scenes, and only the contents cross-fade. That fixity IS
// the argument of this section: one surface, four jobs. The moment the frame
// resizes per scene it stops being a workspace and becomes four screenshots.
export default function ShowcaseFrame({ scene }) {
  const Panel = PANELS[scene.panel];

  // ⚠️ THE PHONE SIZES TO CONTENT; THE DESKTOP DOES NOT. Those are different
  // rules on purpose.
  //
  // On desktop the frame is a fixed 456px on every scene, because a reader
  // clicking four tabs in a row sees the jump and the whole argument of this
  // section is that these four jobs happen in ONE surface.
  //
  // On a phone that argument is already made by the tab bar and the headline
  // staying put, and a fixed height cost more than it bought: sized to the
  // tallest panel (the campaign plan, ~431px) it left the research grid sitting
  // over 200px of nothing. Sized to the shortest it swallowed the analysis
  // panel's third recommendation behind the footer, with no scrollbar and no cut
  // edge to say anything was missing.
  //
  // min-h floors the two short panels so the frame never looks starved (318, down
  // from 380, because the phone type scale and density pass shrank every panel it
  // was measured against), and the
  // spread between the panels is about 50px — small enough that a swipe does not
  // read as the page lurching.
  return (
    <div className="rounded-2xl bg-sand p-1 shadow-xl shadow-ink/10 ring-1 ring-ink/[0.07] md:p-2">
      {/* Below md the chat comes FIRST. On desktop the panel is to the left of
          the chat and the entrance stagger walks the eye ask-then-answer; a
          phone has no left and right to stagger, so the order has to be the
          actual DOM order. Reversing it there is not an inconsistency, it is
          the same rule (ask before answer) expressed in the only axis a phone
          has. */}
      <div className="flex flex-col gap-1 md:h-[456px] md:flex-row md:gap-2">
        <motion.div
          key={`${scene.key}-panel`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          // 280ms: after BOTH chat turns have landed (0ms and 140ms). The panel
          // is the answer to a question the reader has to have read first.
          transition={{ duration: 0.34, ease: "easeOut", delay: 0.28 }}
          className="order-2 min-h-[318px] overflow-hidden rounded-xl bg-paper ring-1 ring-slate/15 md:order-1 md:min-h-0 md:flex-1"
        >
          <Panel />
        </motion.div>

        <div className="order-1 min-h-0 shrink-0 overflow-hidden rounded-xl bg-paper ring-1 ring-slate/15 md:order-2 md:w-[334px]">
          <ShowcaseChat scene={scene} />
        </div>
      </div>
    </div>
  );
}
