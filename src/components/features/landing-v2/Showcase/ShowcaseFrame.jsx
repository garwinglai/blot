"use client";

import { motion } from "framer-motion";
import ShowcaseChat from "./ShowcaseChat";
import AnalyzePanel from "./panels/AnalyzePanel";
import CampaignPanel from "./panels/CampaignPanel";
import ResearchPanelShowcase from "./panels/ResearchPanel";
import CanvasPanel from "./panels/CanvasPanel";
import PageAuditPanel from "./panels/PageAuditPanel";
import { SHOWCASE_HEADER } from "@/content/showcase";

// ⚠️ `pageaudit` is registered but no scene points at it (see showcase.js). It
// stays wired rather than deleted since the panel is finished work and
// restoring it is a one-line scene.
const PANELS = {
  analyze: AnalyzePanel,
  campaign: CampaignPanel,
  research: ResearchPanelShowcase,
  canvas: CanvasPanel,
  pageaudit: PageAuditPanel,
};

// The workspace, exactly as WorkspaceShell builds it: two rounded cards with a
// gutter between them, panel on the left and chat on the right, sitting on a
// sunken surface. Not one card split by a divider — the real shell has a
// draggable gutter there and the two-card reading is what makes the panel feel
// like something you can close.
//
// ⚠️ The frame never moves. Size, proportions, and corner radius are identical
// on all four scenes and only the contents cross-fade — a frame that resized
// per scene would stop reading as one workspace and become four screenshots.
//
// The labels below name which half of the workspace you're looking at, from
// SHOWCASE_HEADER.panelLabels.
//
// ⚠️ The label sits on the gutter, not inside the card. Placed inside, it reads
// as the panel's own title and collides with the PanelHeader already there
// ("Analysis", "Page audit"). On the sand between the two cards it reads as a
// label about the card, which is what it is — hence uppercase 10px slate, the
// same weight as the frame's furniture, not its content.
function HalfLabel({ label, note, accent = false }) {
  return (
    <p className="px-2.5 pb-2 pt-0.5 text-[11px] md:px-3 md:pb-2.5">
      {/* Ink or plum, not slate: slate is this page's colour for metadata
          (timestamps, counts, captions), and these labels carry the section's
          whole argument that the same workspace runs both ways. Blot's half
          takes plum, its colour everywhere else on the page (approve button,
          mention chips), so the two halves are told apart by hue. The note
          stays slate as a gloss on the label. */}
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

  // ⚠️ The phone sizes to content; desktop does not. On desktop the frame is a
  // fixed 456px on every scene, so flipping between tabs reads as one
  // workspace rather than four screenshots at different heights.
  //
  // A phone can't use a fixed height: sized to the tallest panel the short
  // ones float in empty space, sized to the shortest the tall ones clip with
  // no scrollbar. min-h-[318px] floors the short panels without capping the
  // tall ones.
  return (
    <div className="rounded-2xl bg-sand p-1.5 shadow-xl shadow-ink/10 ring-1 ring-ink/[0.07] md:p-3">
      {/* Below md the chat comes first. On desktop the panel sits left of the
          chat and the entrance stagger walks the eye ask-then-answer; a phone
          has no left and right to stagger, so the order has to be the actual
          DOM order. */}
      {/* gap-3 stacked, gap-2 side by side: stacked, each half carries its own
          label right above its card, so a 4px gutter reads as belonging to the
          wrong half — 12px keeps the two groups apart. Side by side there's no
          such ambiguity and 8px holds.

          Each half is a column (label on top, card underneath) that takes
          flex-1, so the labels cost height without the frame's md 456px total
          moving. They ship on phones too because the stack puts the chat
          first, and without a label a reader meets "Blot does the work" with
          nothing saying which half they're looking at. */}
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
