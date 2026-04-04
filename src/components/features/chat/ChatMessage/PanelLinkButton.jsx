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
      className="flex w-fit items-center gap-2 mt-3 mb-1 rounded-xl border border-slate/15 bg-slate/[0.04] px-4 py-2.5 text-sm font-medium text-ink shadow-xs hover:bg-slate/8 hover:shadow-sm active:bg-slate/12 transition-all duration-150 cursor-pointer"
    >
      {Icon && <Icon className="w-4 h-4 text-slate/50" />}
      <span>{children}</span>
      <ChevronRightIcon className="w-3.5 h-3.5 text-slate/30" />
    </button>
  );
}
