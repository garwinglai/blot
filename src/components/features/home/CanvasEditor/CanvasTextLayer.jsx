"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { Text, Rect, Transformer } from "react-konva";

// hex (#rgb/#rrggbb) → rgba string, for a semi-transparent background fill.
function hexToRgba(hex, alpha = 1) {
  let h = (hex || "").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return hex;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export default function CanvasTextLayer({ layer, isSelected, onSelect, onTransformEnd, onDragEnd, onTextChange, stageRef }) {
  const textRef = useRef(null);
  const transformerRef = useRef(null);
  const [isEditing, setIsEditing] = useState(false);
  const [box, setBox] = useState(null); // measured text bounds for the bg/border box

  useEffect(() => {
    if (isSelected && transformerRef.current && textRef.current && !isEditing) {
      transformerRef.current.nodes([textRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected, isEditing]);

  // A background/border box is only drawn when the style asks for one — so the
  // home editor (which never sets these) is completely unaffected.
  const s = layer.style || {};
  const hasBox = !!s.backgroundColor || (s.borderWidth || 0) > 0;

  const measure = useCallback(() => {
    const n = textRef.current;
    if (!n) return;
    setBox({ x: n.x(), y: n.y(), width: n.width() * n.scaleX(), height: n.height() * n.scaleY(), rotation: n.rotation() });
  }, []);

  // Keep the box synced to the text whenever its metrics or transform change.
  useEffect(() => {
    if (hasBox) measure();
  }, [hasBox, measure, layer.content, s.fontSize, s.fontFamily, s.fontWeight, s.fontStyle, s.lineHeight, s.align,
    layer.transform?.width, layer.transform?.x, layer.transform?.y, layer.transform?.rotation]);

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
  const pad = Math.round((style.fontSize || 24) * 0.2);

  return (
    <>
      {hasBox && box && (
        <Rect
          x={box.x}
          y={box.y}
          offsetX={pad}
          offsetY={pad}
          width={box.width + pad * 2}
          height={box.height + pad * 2}
          rotation={box.rotation}
          fill={style.backgroundColor ? hexToRgba(style.backgroundColor, style.backgroundOpacity ?? 1) : undefined}
          stroke={style.borderWidth ? style.borderColor || "#000000" : undefined}
          strokeWidth={style.borderWidth || 0}
          cornerRadius={style.borderRadius || 0}
          listening={false}
        />
      )}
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
        onDragMove={hasBox ? measure : undefined}
        onTransform={hasBox ? measure : undefined}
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
