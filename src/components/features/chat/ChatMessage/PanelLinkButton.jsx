"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  SwatchIcon,
  CubeIcon,
  ShoppingBagIcon,
  Cog6ToothIcon,
  PuzzlePieceIcon,
  ChartBarIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";

const PANEL_MAP = {
  brandkit:     { panel: "brandkit",     Icon: SwatchIcon },
  assets:       { panel: "assets",       Icon: CubeIcon },
  products:     { panel: "products",     Icon: ShoppingBagIcon },
  settings:     { panel: "settings",     Icon: Cog6ToothIcon },
  integrations: { panel: "integrations", Icon: PuzzlePieceIcon },
  campaigns:    { panel: "campaigns",    Icon: ChartBarIcon },
};

/**
 * A button in Blot's prose that opens a panel ("Add the page link").
 *
 * Plum, the same edge and wash as the reply tabs under a message, because plum is the
 * accent that flips with the theme and so reads on both sand and coal. Apricot is fixed
 * and went muddy brown on the dark ground. It stays an inline pill with its panel's icon
 * and a chevron, so it reads as "opens something" rather than "sends a reply", and it is
 * only a little taller than the text so the sentence around it keeps its line spacing.
 */
export default function PanelLinkButton({ panel, panelData, children }) {
  const { openPanel } = useWorkspace();
  const entry = PANEL_MAP[panel];
  const section = panelData?.section;
  const Icon = (section && entry?.sectionIcons?.[section]) || entry?.Icon;

  return (
    <button
      type="button"
      onClick={() => openPanel(entry?.panel ?? panel, panelData ?? entry?.data)}
      className="inline-flex align-middle items-center gap-1.5 mx-0.5 px-2 py-0.5 rounded-lg border border-plum/25 bg-plum/[0.06] text-[13px] leading-5 font-semibold text-plum hover:bg-plum/[0.12] hover:border-plum/45 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/50"
    >
      {Icon && <Icon aria-hidden="true" className="w-3.5 h-3.5" />}
      <span>{children}</span>
      <ChevronRightIcon aria-hidden="true" className="w-3 h-3 text-plum/70" />
    </button>
  );
}
