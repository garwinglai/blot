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

    // The stage is scaled to fit the panel, so the text renders smaller than its
    // native pixels. Size the editor by the node's ABSOLUTE scale (stage fit/zoom
    // + node scale) so the box matches the on-screen text instead of ballooning.
    const abs = textNode.getAbsoluteScale();
    const rotation = textNode.rotation();

    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    textarea.value = layer.content || "";
    Object.assign(textarea.style, {
      position: "fixed",
      top: `${stageBox.top + pos.y}px`,
      left: `${stageBox.left + pos.x}px`,
      width: `${textNode.width() * abs.x}px`,
      height: `${textNode.height() * abs.y}px`,
      fontSize: `${(layer.style?.fontSize || 24) * abs.y}px`,
      fontFamily: layer.style?.fontFamily || "Inter, sans-serif",
      fontWeight: layer.style?.fontWeight || "600",
      fontStyle: layer.style?.fontStyle === "italic" ? "italic" : "normal",
      textDecoration: layer.style?.textDecoration || "none",
      textAlign: layer.style?.align || "left",
      color: layer.style?.fill || "#1a1a1a",
      border: "1px solid #6366f1",
      boxSizing: "border-box",
      padding: "0",
      margin: "0",
      overflow: "hidden",
      background: "white",
      outline: "none",
      resize: "none",
      lineHeight: String(layer.style?.lineHeight || 1.2),
      transform: rotation ? `rotate(${rotation}deg)` : "none",
      transformOrigin: "top left",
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
  const bw = style.borderWidth || 0;

  return (
    <>
      {/* Background fill — exactly the selection box, never grows. */}
      {box && style.backgroundColor && (
        <Rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          rotation={box.rotation}
          fill={hexToRgba(style.backgroundColor, style.backgroundOpacity ?? 1)}
          cornerRadius={style.borderRadius || 0}
          listening={false}
        />
      )}
      {/* Border — drawn just OUTSIDE the selection box, so only it extends past
          the box. Offsetting the path by half the stroke puts the inner edge on
          the selection edge and the whole stroke outside it. */}
      {box && bw > 0 && (
        <Rect
          x={box.x}
          y={box.y}
          offsetX={bw / 2}
          offsetY={bw / 2}
          width={box.width + bw}
          height={box.height + bw}
          rotation={box.rotation}
          stroke={style.borderColor || "#000000"}
          strokeWidth={bw}
          cornerRadius={(style.borderRadius || 0) + bw / 2}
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
        textDecoration={style.textDecoration || ""}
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
