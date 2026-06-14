"use client";

import { useRef, useEffect, useState } from "react";
import { Stage, Layer, Image as KonvaImage, Line, Circle } from "react-konva";
import useImage from "use-image";
import { APRICOT_RGB } from "./maskUtils";

const CHECKER = "repeating-conic-gradient(#e2e2e2 0% 25%, #f2f2f2 0% 50%) 50% / 18px 18px";

/**
 * The editing surface. Renders the base image, the apricot selection (Brush
 * strokes drawn live, or a Smart Select overlay), and routes pointer events to
 * the active tool. The Stage is scaled to fit so all internal coordinates are
 * the image's native pixels — exactly what the masks need.
 */
export default function EditStageKonva({ image, tool, brushLines, setBrushLines, selection, onSegment, busy }) {
  const wrapRef = useRef(null);
  const drawingRef = useRef(false);
  const [box, setBox] = useState({ width: 600, height: 500 });
  const [cursor, setCursor] = useState(null);
  const [baseImg] = useImage(image?.url || null, "anonymous");
  const [overlayImg] = useImage(selection?.overlaySrc || null, "anonymous");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setBox({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!image) return <div ref={wrapRef} className="w-full h-full" />;

  const scale = Math.min((box.width - 24) / image.width, (box.height - 24) / image.height, 1);
  const brushSize = Math.max(12, Math.round(Math.max(image.width, image.height) / 22));
  const isBrush = tool === "brush";

  const pointAt = (e) => {
    const stage = e.target.getStage();
    const pos = stage.getPointerPosition();
    const s = stage.scaleX() || 1;
    return { x: pos.x / s, y: pos.y / s };
  };

  const onDown = (e) => {
    if (busy) return;
    const p = pointAt(e);
    if (isBrush) {
      drawingRef.current = true;
      setBrushLines([...brushLines, { points: [p.x, p.y], brushSize }]);
    } else {
      onSegment(p);
    }
  };

  const onMove = (e) => {
    const p = pointAt(e);
    setCursor(p);
    if (!isBrush || !drawingRef.current) return;
    const last = brushLines[brushLines.length - 1];
    if (!last) return;
    const next = { ...last, points: [...last.points, p.x, p.y] };
    setBrushLines([...brushLines.slice(0, -1), next]);
  };

  const endStroke = () => { drawingRef.current = false; };

  return (
    <div
      ref={wrapRef}
      className="w-full h-full flex items-center justify-center rounded-xl overflow-hidden"
      style={{ background: CHECKER, cursor: isBrush ? "none" : busy ? "wait" : "crosshair" }}
    >
      <Stage
        width={image.width * scale}
        height={image.height * scale}
        scaleX={scale}
        scaleY={scale}
        onMouseDown={onDown}
        onMouseMove={onMove}
        onMouseUp={endStroke}
        onMouseLeave={() => { setCursor(null); endStroke(); }}
        onTouchStart={onDown}
        onTouchMove={onMove}
        onTouchEnd={endStroke}
      >
        <Layer>
          {baseImg && <KonvaImage image={baseImg} width={image.width} height={image.height} />}
          {overlayImg && (
            <KonvaImage image={overlayImg} width={image.width} height={image.height} listening={false} />
          )}
          {brushLines.map((line, i) => (
            <Line
              key={i}
              points={line.points}
              stroke={`rgba(${APRICOT_RGB}, 0.8)`}
              strokeWidth={line.brushSize}
              lineCap="round"
              lineJoin="round"
              tension={0.4}
              listening={false}
            />
          ))}
          {isBrush && cursor && (
            <Circle
              x={cursor.x}
              y={cursor.y}
              radius={brushSize / 2}
              stroke={`rgba(${APRICOT_RGB}, 0.9)`}
              strokeWidth={1 / scale}
              listening={false}
            />
          )}
        </Layer>
      </Stage>
    </div>
  );
}
