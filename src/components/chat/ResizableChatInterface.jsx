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

  // Set initial width on mount (1/3 of page width)
  useEffect(() => {
    if (width === null && typeof window !== 'undefined') {
      setWidth(window.innerWidth / 3);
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
      className="relative bg-transparent h-full"
      style={{ width: isCollapsed ? "60px" : `${width}px` }}
    >
      {/* Drag Handle */}
      {!isCollapsed && (
        <div
          className="absolute left-0 top-0 w-3 h-full cursor-col-resize z-10 flex items-center justify-center group transition-all duration-200"
          onMouseDown={handleMouseDown}
        >
          <div className="w-0.5 h-12 bg-neutral-dark/20 group-hover:bg-neutral-dark/40 rounded-full transition-all duration-200"></div>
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
