"use client";

import { useRef, useEffect, useState } from "react";
import { Text, Transformer } from "react-konva";

/**
 * Text layer rendered on Konva canvas with transform controls
 * Supports inline editing on double-click
 */
export default function TextLayer({
  layer,
  isSelected,
  onSelect,
  onTransformEnd,
  onDragEnd,
  onTextChange,
  stageRef,
}) {
  const textRef = useRef(null);
  const transformerRef = useRef(null);
  const [isEditing, setIsEditing] = useState(false);

  // Attach transformer when selected
  useEffect(() => {
    if (isSelected && transformerRef.current && textRef.current && !isEditing) {
      transformerRef.current.nodes([textRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected, isEditing]);

  // Handle double-click to edit text
  const handleDoubleClick = () => {
    if (!textRef.current || !stageRef?.current) return;

    const textNode = textRef.current;
    const stage = stageRef.current;
    const stageBox = stage.container().getBoundingClientRect();
    const textPosition = textNode.getAbsolutePosition();
    const areaPosition = {
      x: stageBox.left + textPosition.x,
      y: stageBox.top + textPosition.y,
    };

    // Create textarea for editing
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);

    textarea.value = layer.content || "";
    textarea.style.position = "fixed";
    textarea.style.top = `${areaPosition.y}px`;
    textarea.style.left = `${areaPosition.x}px`;
    textarea.style.width = `${textNode.width() * textNode.scaleX()}px`;
    textarea.style.height = `${textNode.height() * textNode.scaleY() + 20}px`;
    textarea.style.fontSize = `${layer.style?.fontSize || 24}px`;
    textarea.style.fontFamily = layer.style?.fontFamily || "Inter, sans-serif";
    textarea.style.fontWeight = layer.style?.fontWeight || "600";
    textarea.style.color = layer.style?.fill || "#1a1a1a";
    textarea.style.border = "2px solid #6366f1";
    textarea.style.borderRadius = "4px";
    textarea.style.padding = "4px 8px";
    textarea.style.margin = "0";
    textarea.style.overflow = "hidden";
    textarea.style.background = "white";
    textarea.style.outline = "none";
    textarea.style.resize = "none";
    textarea.style.lineHeight = String(layer.style?.lineHeight || 1.2);
    textarea.style.zIndex = "10000";

    textarea.focus();
    setIsEditing(true);

    // Define handlers that can reference each other for proper cleanup
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        textarea.blur();
      }
      if (e.key === "Enter" && !e.shiftKey) {
        textarea.blur();
      }
    };

    const handleBlur = () => {
      // Remove event listeners BEFORE removing from DOM to prevent memory leaks
      textarea.removeEventListener("blur", handleBlur);
      textarea.removeEventListener("keydown", handleKeyDown);

      const newText = textarea.value;
      if (newText !== layer.content) {
        onTextChange?.(newText);
      }

      // Now safe to remove from DOM
      if (textarea.parentNode) {
        document.body.removeChild(textarea);
      }
      setIsEditing(false);
    };

    textarea.addEventListener("blur", handleBlur);
    textarea.addEventListener("keydown", handleKeyDown);
  };

  if (!layer.is_visible) return null;

  const { transform, style = {} } = layer;

  return (
    <>
      <Text
        ref={textRef}
        text={layer.content || "Double-click to edit"}
        x={transform.x || 0}
        y={transform.y || 0}
        width={transform.width || undefined}
        rotation={transform.rotation || 0}
        scaleX={transform.scaleX || 1}
        scaleY={transform.scaleY || 1}
        fontSize={style.fontSize || 24}
        fontFamily={style.fontFamily || "Inter, sans-serif"}
        fontStyle={style.fontWeight === "700" ? "bold" : "normal"}
        fill={style.fill || "#1a1a1a"}
        align={style.align || "left"}
        lineHeight={style.lineHeight || 1.2}
        opacity={layer.opacity ?? 1}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDblClick={handleDoubleClick}
        onDblTap={handleDoubleClick}
        onMouseEnter={(e) => {
          // Change cursor to text cursor on hover to indicate editability
          const stage = e.target.getStage();
          if (stage) stage.container().style.cursor = "text";
        }}
        onMouseLeave={(e) => {
          // Reset cursor
          const stage = e.target.getStage();
          if (stage) stage.container().style.cursor = "default";
        }}
        onDragEnd={(e) => {
          const node = e.target;
          onDragEnd?.({
            ...transform,
            x: node.x(),
            y: node.y(),
          });
        }}
        onTransformEnd={(e) => {
          const node = textRef.current;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();

          // For text, we adjust fontSize instead of scaling
          node.scaleX(1);
          node.scaleY(1);

          onTransformEnd?.({
            x: node.x(),
            y: node.y(),
            width: node.width() * scaleX,
            rotation: node.rotation(),
            scaleX: 1,
            scaleY: 1,
          });
        }}
      />
      {isSelected && !isEditing && (
        <Transformer
          ref={transformerRef}
          enabledAnchors={["middle-left", "middle-right"]}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 20) {
              return oldBox;
            }
            return newBox;
          }}
        />
      )}
    </>
  );
}
