"use client";

import LeftNavMenu from "./LeftNavMenu";

export default function ResizableLeftNavMenu() {
  return (
    <div
      className="bg-bg-dark flex-shrink-0 h-full shadow-[4px_0_12px_rgba(0,0,0,0.03)]"
      style={{ width: "240px" }}
    >
      <LeftNavMenu />
    </div>
  );
}
