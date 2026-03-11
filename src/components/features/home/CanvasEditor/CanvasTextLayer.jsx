"use client";

import { useRef, useEffect, useState } from "react";
import { Text, Transformer } from "react-konva";

export default function CanvasTextLayer({ layer, isSelected, onSelect, onTransformEnd, onDragEnd, onTextChange, stageRef }) {
  const textRef = useRef(null);
  const transformerRef = useRef(null);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (isSelected && transformerRef.current && textRef.current && !isEditing) {
      transformerRef.current.nodes([textRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected, isEditing]);

  const handleDoubleClick = () => {
    if (!textRef.current || !stageRef?.current) return;
    const textNode = textRef.current;
    const stage = stageRef.current;
    const stageBox = stage.container().getBoundingClientRect();
    const pos = textNode.getAbsolutePosition();

    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    textarea.value = layer.content || "";
    Object.assign(textarea.style, {
      position: "fixed",
      top: `${stageBox.top + pos.y}px`,
      left: `${stageBox.left + pos.x}px`,
      width: `${textNode.width() * textNode.scaleX()}px`,
      height: `${textNode.height() * textNode.scaleY() + 20}px`,
      fontSize: `${layer.style?.fontSize || 24}px`,
      fontFamily: layer.style?.fontFamily || "Inter, sans-serif",
      fontWeight: layer.style?.fontWeight || "600",
      color: layer.style?.fill || "#1a1a1a",
      border: "2px solid #6366f1",
      borderRadius: "4px",
      padding: "4px 8px",
      margin: "0",
      overflow: "hidden",
      background: "white",
      outline: "none",
      resize: "none",
      lineHeight: String(layer.style?.lineHeight || 1.2),
      zIndex: "10000",
    });
    textarea.focus();
    setIsEditing(true);

    const handleKeyDown = (e) => {
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) textarea.blur();
    };
    const handleBlur = () => {
      textarea.removeEventListener("blur", handleBlur);
      textarea.removeEventListener("keydown", handleKeyDown);
      const newText = textarea.value;
      if (newText !== layer.content) onTextChange?.(newText);
      if (textarea.parentNode) document.body.removeChild(textarea);
      setIsEditing(false);
    };
    textarea.addEventListener("blur", handleBlur);
    textarea.addEventListener("keydown", handleKeyDown);
  };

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
        fontStyle={`${style.fontWeight === "700" ? "bold" : "normal"}${style.fontStyle === "italic" ? " italic" : ""}`}
        fill={style.fill || "#1a1a1a"}
        align={style.align || "left"}
        lineHeight={style.lineHeight || 1.2}
        opacity={layer.opacity ?? 1}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDblClick={handleDoubleClick}
        onDblTap={handleDoubleClick}
        onDragEnd={(e) => {
          const node = e.target;
          onDragEnd?.({ ...transform, x: node.x(), y: node.y() });
        }}
        onTransformEnd={() => {
          const node = textRef.current;
          const sx = node.scaleX();
          node.scaleX(1);
          node.scaleY(1);
          onTransformEnd?.({ x: node.x(), y: node.y(), width: node.width() * sx, rotation: node.rotation(), scaleX: 1, scaleY: 1 });
        }}
      />
      {isSelected && !isEditing && (
        <Transformer
          ref={transformerRef}
          enabledAnchors={["middle-left", "middle-right"]}
          boundBoxFunc={(oldBox, newBox) => (newBox.width < 20 ? oldBox : newBox)}
        />
      )}
    </>
  );
}
