"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  SwatchIcon,
  CubeIcon,
  ShoppingBagIcon,
  Cog6ToothIcon,
  ChartBarIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";

const PANEL_MAP = {
  brandkit:  { panel: "brandkit",  Icon: SwatchIcon },
  assets:    { panel: "assets",    Icon: CubeIcon },
  products:  { panel: "assets",    Icon: ShoppingBagIcon, data: { tab: "products" } },
  settings:  { panel: "settings",  Icon: Cog6ToothIcon },
  campaigns: { panel: "campaigns", Icon: ChartBarIcon },
};

export default function PanelLinkButton({ panel, children }) {
  const { openPanel } = useWorkspace();
  const entry = PANEL_MAP[panel];
  const Icon = entry?.Icon;

  return (
    <button
      type="button"
      onClick={() => openPanel(entry?.panel ?? panel, entry?.data)}
      className="flex w-fit items-center gap-2 mt-3 mb-1 border-l-2 border-plum/40 pl-3 pr-1 py-1.5 text-sm font-medium text-ink hover:text-plum hover:border-plum transition-colors cursor-pointer"
    >
      {Icon && <Icon className="w-4 h-4 text-plum/60" />}
      <span>{children}</span>
      <ChevronRightIcon className="w-3.5 h-3.5 text-plum/30" />
    </button>
  );
}
