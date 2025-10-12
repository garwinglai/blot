"use client";

import { useState } from "react";
import BackdashLeftNavMenu from "./BackdashLeftNavMenu";

export default function ResizableBackdashLeftNavMenu() {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  return (
    <div 
      className="bg-white border-r border-gray-200 flex-shrink-0 h-full transition-all duration-300"
      style={{ width: isCollapsed ? "60px" : "256px" }}
    >
      <BackdashLeftNavMenu onToggleCollapse={toggleCollapse} isCollapsed={isCollapsed} />
    </div>
  );
}

