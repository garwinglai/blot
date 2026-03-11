"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  SwatchIcon,
  CursorArrowRaysIcon,
  TrashIcon,
  ArrowDownTrayIcon,
  CloudArrowUpIcon,
} from "@heroicons/react/24/outline";
import CanvasToolbarButton from "./CanvasToolbarButton";
import CanvasExportPopover from "./CanvasExportPopover";

export default function CanvasEditorToolbar({
  isOpen,
  onToggle,
  toolMode,
  onSetToolMode,
  hasSelection,
  onDelete,
  onExport,
  onSave,
}) {
  const [exportAction, setExportAction] = useState(null);

  return (
    <div className="self-center bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm flex flex-col items-center py-2 px-1 gap-0.5">
      <CanvasToolbarButton
        icon={SwatchIcon}
        label={isOpen ? "Close canvas" : "Open canvas"}
        active={isOpen}
        onClick={onToggle}
      />

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="toolbar-tools"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="flex flex-col items-center gap-0.5 overflow-hidden"
          >
            <hr className="w-6 border-slate/15 my-1" />

            <CanvasToolbarButton
              icon={CursorArrowRaysIcon}
              label="Select"
              active={toolMode === "select"}
              onClick={() => onSetToolMode("select")}
            />
            <CanvasToolbarButton
              icon="T"
              label="Add text"
              active={toolMode === "text"}
              onClick={() => onSetToolMode("text")}
            />

            <hr className="w-6 border-slate/15 my-1" />

            <CanvasToolbarButton
              icon={TrashIcon}
              label="Delete layer"
              disabled={!hasSelection}
              onClick={onDelete}
            />
            <div className="relative">
              <CanvasToolbarButton
                icon={ArrowDownTrayIcon}
                label="Download"
                onClick={() => setExportAction((v) => (v === "download" ? null : "download"))}
              />
              <CanvasExportPopover
                isOpen={exportAction === "download"}
                onClose={() => setExportAction(null)}
                onSelect={(withBg) => onExport(withBg)}
                actionLabel="Download"
              />
            </div>
            <div className="relative">
              <CanvasToolbarButton
                icon={CloudArrowUpIcon}
                label="Save to assets"
                onClick={() => setExportAction((v) => (v === "save" ? null : "save"))}
              />
              <CanvasExportPopover
                isOpen={exportAction === "save"}
                onClose={() => setExportAction(null)}
                onSelect={(withBg) => onSave(withBg)}
                actionLabel="Save to assets"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
