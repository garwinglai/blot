"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  SwatchIcon,
  CubeIcon,
  ShoppingBagIcon,
  Cog6ToothIcon,
  ChartBarIcon,
  ChevronRightIcon,
  UserGroupIcon,
  MapPinIcon,
  SignalIcon,
} from "@heroicons/react/24/outline";

const PANEL_MAP = {
  brandkit:  { panel: "brandkit",  Icon: SwatchIcon },
  assets:    { panel: "assets",    Icon: CubeIcon },
  products:  { panel: "products",  Icon: ShoppingBagIcon },
  settings:  { panel: "settings",  Icon: Cog6ToothIcon },
  campaigns: { panel: "campaigns", Icon: ChartBarIcon },
  defaults:  { panel: "defaults",  Icon: Cog6ToothIcon, sectionIcons: {
    audience:  UserGroupIcon,
    pixel:     SignalIcon,
    ad_region: MapPinIcon,
  }},
};

export default function PanelLinkButton({ panel, panelData, children }) {
  const { openPanel } = useWorkspace();
  const entry = PANEL_MAP[panel];
  const section = panelData?.section;
  const Icon = (section && entry?.sectionIcons?.[section]) || entry?.Icon;

  return (
    <button
      type="button"
      onClick={() => openPanel(entry?.panel ?? panel, panelData ?? entry?.data)}
      className="inline-flex align-middle items-center gap-1.5 mx-0.5 my-0.5 px-2.5 py-1 rounded-md border border-apricot-deep/45 bg-apricot-deep/[0.08] text-sm font-medium text-ink hover:bg-apricot-deep/[0.16] hover:border-apricot-deep/70 transition-colors cursor-pointer"
    >
      {Icon && <Icon className="w-4 h-4 text-apricot-deep" />}
      <span>{children}</span>
      <ChevronRightIcon className="w-3.5 h-3.5 text-apricot-deep/70" />
    </button>
  );
}
