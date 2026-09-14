"use client";

import { createContext } from "react";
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

