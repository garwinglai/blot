"use client";

import { useRef, useEffect, useState } from "react";
import { Stage, Layer, Group, Image as KonvaImage, Rect, Transformer } from "react-konva";
import useImage from "use-image";
import CanvasTextLayer from "@/components/features/home/CanvasEditor/CanvasTextLayer";
import CanvasShapeLayer from "./CanvasShapeLayer";

const CHECKER = "repeating-conic-gradient(#e2e2e2 0% 25%, #f2f2f2 0% 50%) 50% / 18px 18px";
const MIN = 16; // smallest allowed crop edge, in image px

// Clamp a crop rect to the image bounds and a minimum size.
function clampRect(r, iw, ih) {
  const width = Math.max(MIN, Math.min(r.width, iw));
  const height = Math.max(MIN, Math.min(r.height, ih));
  const x = Math.max(0, Math.min(r.x, iw - width));
  const y = Math.max(0, Math.min(r.y, ih - height));
  return { x, y, width, height };
}

/**
 * The studio editing surface (Konva). Shows the active image fit-to-panel and
 * hosts the deterministic tools: a crop frame (with a dimmed mask outside it)
 * and draggable/resizable text layers. All node coordinates are the image's
 * native pixels (the stage is scaled to fit), so crop rects and the flattened
 * export both come out at full resolution. exportRef is set to a function that
 * returns the native-res composite (base + overlays) for flatten-on-apply.
 */
export default function EditStageKonva({
  image, mode, cropRect, crop, onCropChange,
  layers = [], selectedLayerId, onSelectLayer, onTransformLayer, onTextChange,
  stageRef, exportRef, zoom = 1,
}) {
  const wrapRef = useRef(null);
  const [box, setBox] = useState({ width: 600, height: 500 });
  const [baseImg] = useImage(image?.url || null, "anonymous");
  const rectRef = useRef(null);
  const trRef = useRef(null);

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

  const cropping = mode === "crop" && !!cropRect;
  // Applied (non-destructive) crop — only while NOT editing the frame. In crop
  // mode the full image is shown so the frame can be dragged anywhere.
  const appliedCrop = !cropping && crop ? crop : null;
  const viewW = appliedCrop ? appliedCrop.width : image?.width || 1;
  const viewH = appliedCrop ? appliedCrop.height : image?.height || 1;
  // Fit the visible area to the panel, then apply the user's zoom on top.
  const fitScale = image ? Math.min((box.width - 24) / viewW, (box.height - 24) / viewH, 1) : 1;
  const scale = fitScale * zoom;

  // Expose a native-resolution export of the composite (base + overlays).
  useEffect(() => {
    if (!exportRef) return undefined;
    exportRef.current = () => {
      const stage = stageRef?.current;
      if (!stage) return null;
      return stage.toDataURL({ pixelRatio: 1 / scale, mimeType: "image/png" });
    };
    return () => {
      if (exportRef) exportRef.current = null;
    };
  }, [exportRef, stageRef, scale]);

  // Attach the transformer to the crop rect while cropping.
  useEffect(() => {
    if (cropping && trRef.current && rectRef.current) {
      trRef.current.nodes([rectRef.current]);
      trRef.current.getLayer().batchDraw();
    }
  }, [cropping, cropRect]);

  if (!image) return <div ref={wrapRef} className="w-full h-full" />;

  const commitFromNode = () => {
    const node = rectRef.current;
    if (!node) return;
    const next = clampRect(
      { x: node.x(), y: node.y(), width: node.width() * node.scaleX(), height: node.height() * node.scaleY() },
      image.width,
      image.height
    );
    node.scaleX(1);
    node.scaleY(1);
    node.setAttrs(next);
    onCropChange?.(next);
  };

  // Click on empty canvas (base image is non-listening, so it falls through to
  // the stage) deselects any selected overlay. Disabled while cropping.
  const handleStageClick = (e) => {
    if (cropping) return;
    if (e.target === e.target.getStage()) onSelectLayer?.(null);
  };

  // The four dim rects around the crop region (top, bottom, left, right).
  const dim = cropRect && [
    { x: 0, y: 0, width: image.width, height: cropRect.y },
    { x: 0, y: cropRect.y + cropRect.height, width: image.width, height: image.height - cropRect.y - cropRect.height },
    { x: 0, y: cropRect.y, width: cropRect.x, height: cropRect.height },
    { x: cropRect.x + cropRect.width, y: cropRect.y, width: image.width - cropRect.x - cropRect.width, height: cropRect.height },
  ];

  return (
    <div
      ref={wrapRef}
      className="w-full h-full flex items-center justify-center rounded-xl overflow-hidden"
      style={{ background: CHECKER }}
    >
      <Stage
        ref={stageRef}
        width={viewW * scale}
        height={viewH * scale}
        scaleX={scale}
        scaleY={scale}
        onClick={handleStageClick}
        onTap={handleStageClick}
      >
        <Layer>
          {/* Offset by the applied crop so the cropped region sits at the origin —
              the stage canvas (sized to the crop) clips everything outside it,
              including on export. While cropping, overlays stay visible (so the
              crop preview shows the full composite) but go non-interactive so they
              don't fight the crop frame. */}
          <Group x={appliedCrop ? -appliedCrop.x : 0} y={appliedCrop ? -appliedCrop.y : 0} listening={!cropping}>
            {baseImg && <KonvaImage image={baseImg} width={image.width} height={image.height} listening={false} />}

            {layers.map((layer) =>
              layer.type === "shape" ? (
                <CanvasShapeLayer
                  key={layer.id}
                  layer={layer}
                  isSelected={!cropping && selectedLayerId === layer.id}
                  onSelect={() => onSelectLayer?.(layer.id)}
                  onTransformEnd={(t) => onTransformLayer?.(layer.id, t)}
                  onDragEnd={(t) => onTransformLayer?.(layer.id, t)}
                />
              ) : (
                <CanvasTextLayer
                  key={layer.id}
                  layer={layer}
                  isSelected={!cropping && selectedLayerId === layer.id}
                  onSelect={() => onSelectLayer?.(layer.id)}
                  onTransformEnd={(t) => onTransformLayer?.(layer.id, t)}
                  onDragEnd={(t) => onTransformLayer?.(layer.id, t)}
                  onTextChange={(text) => onTextChange?.(layer.id, text)}
                  stageRef={stageRef}
                />
              )
            )}
          </Group>

          {cropping && (
            <>
              {dim.map((d, i) => (
                <Rect key={i} {...d} fill="rgba(20,20,20,0.55)" listening={false} />
              ))}
              <Rect
                ref={rectRef}
                x={cropRect.x}
                y={cropRect.y}
                width={cropRect.width}
                height={cropRect.height}
                stroke="#fff"
                strokeWidth={1 / scale}
                dash={[6 / scale, 4 / scale]}
                draggable
                onDragMove={commitFromNode}
                onDragEnd={commitFromNode}
                onTransform={commitFromNode}
                onTransformEnd={commitFromNode}
              />
              <Transformer
                ref={trRef}
                rotateEnabled={false}
                keepRatio={false}
                ignoreStroke
                anchorSize={10 / scale}
                borderStrokeWidth={1 / scale}
                boundBoxFunc={(oldBox, newBox) => (newBox.width < MIN * scale || newBox.height < MIN * scale ? oldBox : newBox)}
              />
            </>
          )}
        </Layer>
      </Stage>
    </div>
  );
}
