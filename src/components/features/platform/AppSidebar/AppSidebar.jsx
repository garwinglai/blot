"use client";

import { motion } from "motion/react";
import {
  BuildingStorefrontIcon,
  ShoppingBagIcon,
  PhotoIcon,
  PaintBrushIcon,
  Cog6ToothIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import SidebarButton from "./SidebarButton";

const MENU_ITEMS = [
  { id: "campaigns", icon: BuildingStorefrontIcon, label: "Campaigns" },
  { id: "products", icon: ShoppingBagIcon, label: "Products" },
  { id: "divider-1", divider: true },
  { id: "assets", icon: PhotoIcon, label: "Assets" },
  { id: "brandkit", icon: PaintBrushIcon, label: "Brand Kit" },
  { id: "divider-2", divider: true },
  { id: "settings", icon: Cog6ToothIcon, label: "Settings" },
];

export default function AppSidebar() {
  const { activePanel, openPanel, closePanel, isMenuExpanded, toggleMenu } = useWorkspace();

  const handlePanelClick = (panelId) => {
    if (activePanel === panelId) closePanel();
    else openPanel(panelId);
  };

  return (
    <motion.nav
      animate={{ width: isMenuExpanded ? 192 : 56 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="shrink-0 flex flex-col bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm py-3 px-1.5 overflow-hidden"
    >
      <div className="flex flex-col gap-0.5">
        {MENU_ITEMS.map((item) =>
          item.divider ? (
            <hr key={item.id} className="border-slate/15 my-1.5 mx-2" />
          ) : (
            <SidebarButton
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={activePanel === item.id}
              expanded={isMenuExpanded}
              onClick={() => handlePanelClick(item.id)}
            />
          )
        )}

        <hr className="border-slate/15 my-1.5 mx-2" />

        {/* Expand/Collapse */}
        <SidebarButton
          icon={isMenuExpanded ? ChevronLeftIcon : ChevronRightIcon}
          label={isMenuExpanded ? "Collapse" : "Expand"}
          expanded={isMenuExpanded}
          onClick={toggleMenu}
        />
      </div>
    </motion.nav>
  );
}
