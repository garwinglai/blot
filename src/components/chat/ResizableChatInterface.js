"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ChatInterface from "./ChatInterface";

export default function ResizableChatInterface() {
  const [width, setWidth] = useState(null); // Will be set on mount
  const [isResizing, setIsResizing] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const containerRef = useRef(null);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  // Set initial width on mount
  useEffect(() => {
    if (width === null && typeof window !== 'undefined') {
      setWidth(window.innerWidth / 4); // Default to 1/3 of page width
    }
  }, [width]);

  const handleMouseDown = (e) => {
    setIsResizing(true);
    startXRef.current = e.clientX;
    startWidthRef.current = width;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleMouseMove = useCallback((e) => {
    if (!isResizing) return;

    const deltaX = startXRef.current - e.clientX; // Inverted because we're dragging from the left
    const minWidth = window.innerWidth / 4; // 1/4 of page width
    const maxWidth = window.innerWidth / 2; // 1/2 of page width
    const newWidth = Math.max(
      minWidth,
      Math.min(maxWidth, startWidthRef.current + deltaX)
    );

    // Direct DOM manipulation for immediate response - no React state updates during drag
    if (containerRef.current) {
      containerRef.current.style.width = `${newWidth}px`;
    }
  }, [isResizing]);

  const handleMouseUp = useCallback(() => {
    // Sync the final width with React state
    if (containerRef.current) {
      const finalWidth = parseInt(containerRef.current.style.width);
      setWidth(finalWidth);
    }

    setIsResizing(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  useEffect(() => {
    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  // Don't render until width is set
  if (width === null) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className="relative bg-white border-l border-gray-200 h-full transition-all duration-300"
      style={{ width: isCollapsed ? "60px" : `${width}px` }}
    >
      {/* Drag Handle - only show when not collapsed */}
      {!isCollapsed && (
        <div
          className="absolute left-0 top-0 w-2 h-full bg-gray-100 hover:bg-blue-100 cursor-col-resize transition-all duration-200 z-10 flex items-center justify-center group border-r border-gray-200"
          onMouseDown={handleMouseDown}
        >
          {/* Drag Icon */}
          <div className="flex flex-col space-y-1 opacity-40 group-hover:opacity-80 transition-opacity duration-200">
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
            <div className="w-1 h-1 bg-gray-500 rounded-full"></div>
          </div>
        </div>
      )}

      {/* Chat Interface */}
      <div className="h-full overflow-hidden">
        <ChatInterface
          onToggleCollapse={toggleCollapse}
          isCollapsed={isCollapsed}
        />
      </div>
    </div>
  );
}
