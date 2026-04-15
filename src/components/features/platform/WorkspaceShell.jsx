"use client";

import { AnimatePresence, motion } from "motion/react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import ContextPanel from "./ContextPanel";
import PersistentChatPanel from "./PersistentChatPanel";

export default function WorkspaceShell() {
  const { activePanel, panelData, closePanel } = useWorkspace();

  const isEditMode = activePanel === "assets" && panelData?.mode === "edit";
  const isNarrowPanel = activePanel === "assets" || activePanel === "products";
  const panelFlex = isEditMode ? 1 : isNarrowPanel ? 2 : activePanel === "brandkit" ? 3 : 3;
  const chatFlex = isEditMode ? 1 : isNarrowPanel ? 3 : activePanel === "brandkit" ? 2 : activePanel ? 2 : 1;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden gap-4 p-4">
      <AnimatePresence mode="wait">
        {activePanel && (
          <motion.div
            key={activePanel}
            initial={{ flex: 0, opacity: 0 }}
            animate={{ flex: panelFlex, opacity: 1 }}
            exit={{ flex: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="min-h-0 min-w-0 overflow-hidden"
          >
            <ContextPanel panel={activePanel} panelData={panelData} onClose={closePanel} />
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        animate={{ flex: chatFlex }}
        transition={{ duration: 0.25, ease: "easeInOut" }}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <PersistentChatPanel />
      </motion.div>
    </div>
  );
}
