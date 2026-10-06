"use client";

import { useRef, useEffect, useState } from "react";
import { Stage, Layer, Group, Image as KonvaImage } from "react-konva";
import useImage from "use-image";
import CanvasTextLayer from "@/components/features/home/CanvasEditor/CanvasTextLayer";
import CanvasShapeLayer from "./CanvasShapeLayer";
import CropFrame from "./CropFrame";
import BrushLayer from "./BrushLayer";
import { brushSize } from "./brushMark";

const CHECKER = "repeating-conic-gradient(#e2e2e2 0% 25%, #f2f2f2 0% 50%) 50% / 18px 18px";
const noop = () => {};

/**
 * The editing surface (Konva). Shows the active image fit to the panel and hosts
 * the two hands-on tools: the crop frame and the brush. Every coordinate is the
 * image's native px (the stage is scaled to fit), so crops, marks and exports all
 * come out at full resolution.
 *
 * exportRef is set to ({ marked }) → data URL of the visible picture. Plain is a
 * PNG of the composite; marked adds the brush mark and is a JPEG, since it is
 * only a pointer for the model and the request body has a size limit.
 *
 * Overlay layers from older sessions (the retired text and shape tools) still
 * render, inert, so a saved edit looks and exports the way it was left.
 */
export default function EditStageKonva({
  image, mode, cropRect, crop, onCropChange, layers = [], strokes = [], onStroke, busy, stageRef, exportRef, zoom = 1,
}) {
  const wrapRef = useRef(null);
  const markRef = useRef(null);
  const cursorRef = useRef(null);
  const [box, setBox] = useState({ width: 600, height: 500 });
  const [baseImg] = useImage(image?.url || null, "anonymous");
  // The stroke being drawn. The ref is the truth (pointer events outrun React
  // renders, so state alone drops the start and end of a quick flick); the
  // state copy only exists to repaint it.
  const liveRef = useRef(null);
  const [live, setLive] = useState(null);
  const [cursor, setCursor] = useState(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setBox({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cropping = mode === "crop" && !!cropRect;
  const brushing = mode === "brush" && !busy;
  // Applied crop, only while NOT editing the frame (crop mode shows the full image).
  const appliedCrop = !cropping && crop ? crop : null;
  const view = appliedCrop || { x: 0, y: 0, width: image?.width || 1, height: image?.height || 1 };
  // Fit the visible area to the panel, then apply the zoom on top.
  const scale = (image ? Math.min((box.width - 24) / view.width, (box.height - 24) / view.height, 1) : 1) * zoom;
  const size = brushSize(view);

  useEffect(() => {
    if (!exportRef) return undefined;
    exportRef.current = ({ marked = false } = {}) => {
      const stage = stageRef?.current;
      if (!stage) return null;
      markRef.current?.visible(marked);
      cursorRef.current?.visible(false);
      try {
        return marked
          ? stage.toDataURL({ pixelRatio: 1 / scale, mimeType: "image/jpeg", quality: 0.85 })
          : stage.toDataURL({ pixelRatio: 1 / scale, mimeType: "image/png" });
      } finally {
        markRef.current?.visible(true);
        cursorRef.current?.visible(true);
      }
    };
    return () => { exportRef.current = null; };
  }, [exportRef, stageRef, scale]);

  if (!image) return <div ref={wrapRef} className="w-full h-full" />;

  const toImage = () => {
    const p = stageRef.current?.getPointerPosition();
    return p ? { x: p.x / scale + view.x, y: p.y / scale + view.y } : null;
  };
  const onDown = () => {
    if (!brushing) return;
    const p = toImage();
    if (!p) return;
    liveRef.current = [p.x, p.y];
    setLive(liveRef.current);
    // A stroke that leaves the stage still ends where the pointer is released.
    window.addEventListener("pointerup", () => {
      const pts = liveRef.current;
      liveRef.current = null;
      setLive(null);
      if (pts) onStroke?.(pts);
    }, { once: true });
  };
  const onMove = () => {
    if (!brushing) return;
    const p = toImage();
    setCursor(p);
    if (p && liveRef.current) {
      liveRef.current = [...liveRef.current, p.x, p.y];
      setLive(liveRef.current);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`w-full h-full flex overflow-auto ${brushing ? "touch-none" : ""}`}
      style={{ cursor: brushing ? "none" : "default" }}
    >
      {/* m-auto, not justify-center: a zoomed stage stays scrollable to its top-left edge. */}
      <div className="m-auto shrink-0 p-3">
        <Stage
          ref={stageRef}
          width={view.width * scale}
          height={view.height * scale}
          scaleX={scale}
          scaleY={scale}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerLeave={() => setCursor(null)}
          style={{ background: CHECKER }}
        >
          <Layer>
            <Group x={-view.x} y={-view.y}>
              {baseImg && <KonvaImage image={baseImg} width={image.width} height={image.height} listening={false} />}
              <Group listening={false}>
                {layers.map((layer) =>
                  layer.type === "shape"
                    ? <CanvasShapeLayer key={layer.id} layer={layer} isSelected={false} onSelect={noop} onTransformEnd={noop} onDragEnd={noop} />
                    : <CanvasTextLayer key={layer.id} layer={layer} isSelected={false} onSelect={noop} onTransformEnd={noop} onDragEnd={noop} onTextChange={noop} stageRef={stageRef} />,
                )}
              </Group>
              {!cropping && (
                <BrushLayer strokes={strokes} live={live} size={size} cursor={brushing ? cursor : null} scale={scale} markRef={markRef} cursorRef={cursorRef} />
              )}
            </Group>
            {cropping && <CropFrame image={image} cropRect={cropRect} scale={scale} onChange={onCropChange} />}
          </Layer>
        </Stage>
      </div>
    </div>
  );
}
