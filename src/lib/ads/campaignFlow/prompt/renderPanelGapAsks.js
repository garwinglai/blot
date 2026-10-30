/**
 * The research questions a button answers (Connect Meta), printed in code under Blot's opening.
 *
 * ⚠️ ONE WRITER (dogfood 2026-10-29, Allbirds). Connecting Meta was the turn's only question, and
 * Blot skipped it: it wrote "building on category benchmarks" and asked about the ads instead, so
 * the button never showed. A question the owner answers by opening a panel is the same every time,
 * so it is printed from the record, like the step buttons (stepWayOut). Pure.
 */
import { splitAskedGaps } from "../research/gaps";

const ASK = {
  meta_connection: "**Want to connect your Meta ad account?** Without it I plan from category benchmarks, not your own past costs and pixel data.",
};

/** The asked gaps a panel button answers. Pure. */
export const panelGaps = (research) => splitAskedGaps(research?.gaps).asked.filter((g) => g.fix?.kind === "panel" && g.fix.href);

export function renderPanelGapAsks(research) {
  return panelGaps(research)
    .map((g) => `${ASK[g.id] || `**${g.fix.label}?** ${g.why.charAt(0).toUpperCase()}${g.why.slice(1)}.`}\n\n[${g.fix.label}](${g.fix.href})`)
    .join("\n\n");
}
