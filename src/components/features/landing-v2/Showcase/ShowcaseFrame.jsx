"use client";

import { motion } from "framer-motion";
import ShowcaseChat from "./ShowcaseChat";
import AnalyzePanel from "./panels/AnalyzePanel";
import CampaignPanel from "./panels/CampaignPanel";
import ResearchPanelShowcase from "./panels/ResearchPanel";
import CanvasPanel from "./panels/CanvasPanel";
import PageAuditPanel from "./panels/PageAuditPanel";
import { SHOWCASE_HEADER } from "@/content/showcase";

// ⚠️ `research` AND `pageaudit` ARE REGISTERED BUT UNREACHABLE. No scene points
// at them since the tabs became three roles (see showcase.js). They are kept
// wired, not deleted, because both are real features and both panels are
// finished work — restoring either is a one-line scene, and re-drawing them
// from scratch would not be. Delete them only when the decision to leave those
// features off this section is settled.
const PANELS = {
  analyze: AnalyzePanel,
  campaign: CampaignPanel,
  research: ResearchPanelShowcase,
  canvas: CanvasPanel,
  pageaudit: PageAuditPanel,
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
// Names which half of the workspace you are looking at, in the SAME two words
// as the chips under the section title.
//
// ⚠️ THIS IS WHY THE TWO-COLUMN HEADING COULD BE DELETED. The heading asserted
// that the workspace runs both ways; these labels show it, on the halves
// themselves. The strings come from SHOWCASE_HEADER.panelLabels and must stay
// identical to SHOWCASE_HEADER.modes or the chips stop being a legend.
//
// ⚠️ IT SITS ON THE GUTTER, NOT INSIDE THE CARD. Placed inside, it reads as the
// panel's own title and collides with the PanelHeader already there ("Analysis",
// "Page audit"). On the sand between the two cards it reads as a label ABOUT the
// card, which is what it is. That is also why it is uppercase 10px slate: the
// same weight as the frame's furniture, not its content.
function HalfLabel({ label, note, accent = false }) {
  return (
    // ⚠️ THE PADDING IS THE POINT AS MUCH AS THE SIZE. At px-1 pb-1 this line sat
    // 4px off the frame's own edge and 4px above the card it names, so it read as
    // something wedged into a corner rather than as a label with a job. The room
    // around it is what makes it look placed.
    <p className="px-2.5 pb-2 pt-0.5 text-[11px] md:px-3 md:pb-2.5">
      {/* ⚠️ THE MODE IS INK OR PLUM, NOT SLATE, and that is the "more
          noticeable". Slate is this page's colour for metadata — timestamps,
          counts, captions — and these two labels are carrying the section's
          entire argument, which is that the same workspace runs both ways.
          Filed with the small print, they were invisible.

          Blot's half takes plum. It is Blot's colour everywhere else on the
          page (the approve button, the mention chips), so the two halves are
          told apart by hue rather than by reading them, and the accent lands on
          the half a reader is being asked to find interesting.

          The note stays slate: it is a gloss on the label, and if both halves of
          the line shout, neither does. */}
      <span
        className={`font-semibold uppercase tracking-wide ${
          accent ? "text-plum" : "text-ink"
        }`}
      >
        {label}
      </span>
      <span className="text-slate"> · {note}</span>
    </p>
  );
}

export default function ShowcaseFrame({ scene }) {
  const Panel = PANELS[scene.panel];
  const { panel: panelLabel, chat: chatLabel } = SHOWCASE_HEADER.panelLabels;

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
    <div className="rounded-2xl bg-sand p-1.5 shadow-xl shadow-ink/10 ring-1 ring-ink/[0.07] md:p-3">
      {/* Below md the chat comes FIRST. On desktop the panel is to the left of
          the chat and the entrance stagger walks the eye ask-then-answer; a
          phone has no left and right to stagger, so the order has to be the
          actual DOM order. Reversing it there is not an inconsistency, it is
          the same rule (ask before answer) expressed in the only axis a phone
          has. */}
      {/* ⚠️ gap-3 STACKED, gap-2 SIDE BY SIDE. On a phone the two halves sit
          one above the other and each carries its own label, so a 4px gutter
          put "YOU WORK · Blot guides" almost touching the card above it —
          the label read as belonging to the wrong half. 12px separates the
          two groups; side by side there is no such ambiguity and 8px holds.

          ⚠️ EACH HALF IS NOW A COLUMN: label on top, card underneath. The frame's
          md height did NOT grow to pay for the labels — the cards take flex-1
          inside their column and absorb it — so the 456px total still holds and
          the page below does not move.

          The labels ship on phones too, and they matter MORE there: the stack
          puts the chat first, so without them a reader meets "Blot does the
          work" with nothing saying which half they are looking at. They cost
          about 36px of the phone's frame height, which is the price of the
          section's argument being legible on the screen most people read it on. */}
      <div className="flex flex-col gap-3 md:h-[456px] md:flex-row md:gap-2">
        <div className="order-2 flex min-w-0 flex-col md:order-1 md:flex-1">
          <HalfLabel label={panelLabel.label} note={panelLabel.note} />
          <motion.div
            key={`${scene.key}-panel`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            // 280ms: after BOTH chat turns have landed (0ms and 140ms). The panel
            // is the answer to a question the reader has to have read first.
            transition={{ duration: 0.34, ease: "easeOut", delay: 0.28 }}
            className="min-h-[318px] flex-1 overflow-hidden rounded-xl bg-paper ring-1 ring-slate/15 md:min-h-0"
          >
            <Panel />
          </motion.div>
        </div>

        <div className="order-1 flex shrink-0 flex-col md:order-2 md:w-[334px]">
          <HalfLabel label={chatLabel.label} note={chatLabel.note} accent />
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-paper ring-1 ring-slate/15">
            <ShowcaseChat scene={scene} />
          </div>
        </div>
      </div>
    </div>
  );
}
