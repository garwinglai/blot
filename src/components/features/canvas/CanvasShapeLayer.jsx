"use client";

import { useRef, useEffect } from "react";
import { Rect, Ellipse, Transformer } from "react-konva";

/**
 * A draggable/resizable shape overlay (rectangle or ellipse). Follows the same
 * box-transform model as the image/text layers — { x, y, width, height } in
 * image px — so it flattens 1:1. Ellipse is positioned by its bounding box and
 * converted to/from center+radii here. strokeScaleEnabled is off so the border
 * keeps its set width while resizing instead of fattening.
 */
export default function CanvasShapeLayer({ layer, isSelected, onSelect, onTransformEnd, onDragEnd }) {
  const ref = useRef(null);
  const trRef = useRef(null);

  useEffect(() => {
    if (isSelected && trRef.current && ref.current) {
      trRef.current.nodes([ref.current]);
      trRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  const { transform: t, style = {}, opacity = 1, shape } = layer;
  const isEllipse = shape === "ellipse";

  const common = {
    ref,
    fill: style.fill,
    stroke: style.strokeWidth ? style.stroke : undefined,
    strokeWidth: style.strokeWidth || 0,
    strokeScaleEnabled: false,
    opacity,
    rotation: t.rotation || 0,
    draggable: true,
    onClick: onSelect,
    onTap: onSelect,
  };

  const handleDragEnd = (e) => {
    const node = e.target;
    const x = isEllipse ? node.x() - t.width / 2 : node.x();
    const y = isEllipse ? node.y() - t.height / 2 : node.y();
    onDragEnd?.({ ...t, x, y });
  };

  const handleTransformEnd = () => {
    const node = ref.current;
    const sx = node.scaleX();
    const sy = node.scaleY();
    node.scaleX(1);
    node.scaleY(1);
    const width = Math.max(5, (isEllipse ? node.radiusX() * 2 : node.width()) * sx);
    const height = Math.max(5, (isEllipse ? node.radiusY() * 2 : node.height()) * sy);
    const x = isEllipse ? node.x() - width / 2 : node.x();
    const y = isEllipse ? node.y() - height / 2 : node.y();
    onTransformEnd?.({ x, y, width, height, rotation: node.rotation(), scaleX: 1, scaleY: 1 });
  };

  return (
    <>
      {isEllipse ? (
        <Ellipse
          {...common}
          x={t.x + t.width / 2}
          y={t.y + t.height / 2}
          radiusX={t.width / 2}
          radiusY={t.height / 2}
          onDragEnd={handleDragEnd}
          onTransformEnd={handleTransformEnd}
        />
      ) : (
        <Rect
          {...common}
          x={t.x}
          y={t.y}
          width={t.width}
          height={t.height}
          cornerRadius={style.cornerRadius || 0}
          onDragEnd={handleDragEnd}
          onTransformEnd={handleTransformEnd}
        />
      )}
      {isSelected && (
        <Transformer
          ref={trRef}
          rotateEnabled
          keepRatio={false}
          boundBoxFunc={(oldBox, newBox) => (newBox.width < 5 || newBox.height < 5 ? oldBox : newBox)}
        />
      )}
    </>
  );
}
