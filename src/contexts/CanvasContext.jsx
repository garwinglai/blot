"use client";

import { createContext, useContext } from "react";
import useCanvasEditor from "@/components/features/home/CanvasEditor/useCanvasEditor";
import useCanvasExport from "@/components/features/home/CanvasEditor/useCanvasExport";

const CanvasContext = createContext(null);

export function CanvasProvider({ children }) {
  const canvas = useCanvasEditor();
  const canvasExport = useCanvasExport();

  return (
    <CanvasContext.Provider value={{ canvas, canvasExport }}>
      {children}
    </CanvasContext.Provider>
  );
}

export function useCanvas() {
  const ctx = useContext(CanvasContext);
  if (!ctx) throw new Error("useCanvas must be used within CanvasProvider");
  return ctx;
}
