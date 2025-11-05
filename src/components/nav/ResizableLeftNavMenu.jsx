"use client";

import { useState } from "react";
import LeftNavMenu from "./LeftNavMenu";

export default function ResizableLeftNavMenu() {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  return (
    <div
      className="bg-white/60 flex-shrink-0 h-full transition-all duration-300 shadow-[4px_0_12px_rgba(0,0,0,0.03)]"
      style={{ width: isCollapsed ? "60px" : "280px" }}
    >
      <LeftNavMenu onToggleCollapse={toggleCollapse} isCollapsed={isCollapsed} />
    </div>
  );
}
