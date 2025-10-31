"use client";

import { useState, useRef, useEffect } from "react";
import ChatInterface from "./ChatInterface";

export default function ResizableChatInterface({ campaignId }) {
  const [width, setWidth] = useState(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const containerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  // Set initial width on mount
  useEffect(() => {
    if (width === null && typeof window !== 'undefined') {
      setWidth(window.innerWidth / 4);
    }
  }, [width]);

  // Set up drag handlers once on mount
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current || !containerRef.current) return;

      const deltaX = startXRef.current - e.clientX;
      const minWidth = 300;
      const maxWidth = window.innerWidth / 2;
      const newWidth = Math.max(
        minWidth,
        Math.min(maxWidth, startWidthRef.current + deltaX)
      );

      // Direct DOM update - instant, no re-render
      containerRef.current.style.width = `${newWidth}px`;
    };

    const handleMouseUp = () => {
      if (!isDraggingRef.current) return;

      isDraggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";

      // Update state with final width
      if (containerRef.current) {
        const finalWidth = parseInt(containerRef.current.style.width);
        setWidth(finalWidth);
      }
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const handleMouseDown = (e) => {
    isDraggingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = width;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    e.preventDefault();
  };

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  if (width === null) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className="relative bg-white border-l border-gray-200 h-full"
      style={{ width: isCollapsed ? "60px" : `${width}px` }}
    >
      {/* Drag Handle */}
      {!isCollapsed && (
        <div
          className="absolute left-0 top-0 w-2 h-full bg-gray-100 hover:bg-blue-100 cursor-col-resize z-10 flex items-center justify-center group border-r border-gray-200"
          onMouseDown={handleMouseDown}
        >
          <div className="flex flex-col space-y-1 opacity-40 group-hover:opacity-80 transition-opacity">
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
          </div>
        </div>
      )}

      {/* Chat Interface */}
      <div className="h-full overflow-hidden">
        <ChatInterface
          campaignId={campaignId}
          onToggleCollapse={toggleCollapse}
          isCollapsed={isCollapsed}
        />
      </div>
    </div>
  );
}
