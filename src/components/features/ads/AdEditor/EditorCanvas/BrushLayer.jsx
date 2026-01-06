"use client";

import { useRef, useState, useEffect } from "react";
import { Line, Circle } from "react-konva";

/**
 * Brush layer for painting selection masks
 * Users can paint areas they want to edit with AI
 */
export default function BrushLayer({
  isActive,
  brushSize = 40,
  canvasWidth,
  canvasHeight,
  onMaskChange,
}) {
  const [lines, setLines] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [cursorPos, setCursorPos] = useState(null);

  // Clear mask when brush mode is deactivated
  useEffect(() => {
    if (!isActive && lines.length > 0) {
      // Keep the mask visible but stop drawing
    }
  }, [isActive, lines.length]);

  // Export mask data when lines change
  useEffect(() => {
    if (lines.length > 0) {
      onMaskChange?.(lines);
    }
  }, [lines, onMaskChange]);

  const handleMouseDown = (e) => {
    if (!isActive) return;
    setIsDrawing(true);
    const stage = e.target.getStage();
    const pos = stage.getPointerPosition();
    // Scale position back to original coordinates
    const scale = stage.scaleX();
    setLines([
      ...lines,
      {
        points: [pos.x / scale, pos.y / scale],
        brushSize,
      },
    ]);
  };

  const handleMouseMove = (e) => {
    const stage = e.target.getStage();
    const pos = stage.getPointerPosition();
    const scale = stage.scaleX();
    const scaledPos = { x: pos.x / scale, y: pos.y / scale };

    setCursorPos(scaledPos);

    if (!isDrawing || !isActive) return;

    const lastLine = lines[lines.length - 1];
    if (lastLine) {
      const newPoints = [...lastLine.points, scaledPos.x, scaledPos.y];
      setLines([
        ...lines.slice(0, -1),
        { ...lastLine, points: newPoints },
      ]);
    }
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
  };

  const handleMouseLeave = () => {
    setCursorPos(null);
    setIsDrawing(false);
  };

  // Clear the mask
  const clearMask = () => {
    setLines([]);
    onMaskChange?.(null);
  };

  // Expose clear function
  useEffect(() => {
    if (window) {
      window.clearBrushMask = clearMask;
    }
    return () => {
      if (window) {
        delete window.clearBrushMask;
      }
    };
  }, []);

  return (
    <>
      {/* Painted mask lines */}
      {lines.map((line, i) => (
        <Line
          key={i}
          points={line.points}
          stroke="rgba(139, 92, 246, 0.5)"
          strokeWidth={line.brushSize}
          lineCap="round"
          lineJoin="round"
          tension={0.5}
          globalCompositeOperation="source-over"
        />
      ))}

      {/* Brush cursor indicator */}
      {isActive && cursorPos && (
        <Circle
          x={cursorPos.x}
          y={cursorPos.y}
          radius={brushSize / 2}
          stroke="rgba(139, 92, 246, 0.8)"
          strokeWidth={2}
          dash={[5, 5]}
          listening={false}
        />
      )}

      {/* Invisible rect to capture events when in brush mode */}
      {isActive && (
        <Line
          points={[0, 0, canvasWidth, 0, canvasWidth, canvasHeight, 0, canvasHeight, 0, 0]}
          closed
          fill="transparent"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onTouchStart={handleMouseDown}
          onTouchMove={handleMouseMove}
          onTouchEnd={handleMouseUp}
        />
      )}
    </>
  );
}
