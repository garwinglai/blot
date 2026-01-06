"use client";

import { useRef, useEffect } from "react";
import { Image, Transformer } from "react-konva";
import useImage from "use-image";

/**
 * Single layer rendered on Konva canvas with transform controls
 */
export default function CanvasLayer({
  layer,
  isSelected,
  onSelect,
  onTransformEnd,
  onDragEnd,
}) {
  const [image] = useImage(layer.image_url, "anonymous");
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  // Attach transformer when selected
  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

  if (!layer.is_visible) return null;

  const { transform } = layer;

  return (
    <>
      <Image
        ref={shapeRef}
        image={image}
        x={transform.x || 0}
        y={transform.y || 0}
        width={transform.width}
        height={transform.height}
        rotation={transform.rotation || 0}
        scaleX={transform.scaleX || 1}
        scaleY={transform.scaleY || 1}
        opacity={layer.opacity}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => {
          const node = e.target;
          onDragEnd?.({
            ...transform,
            x: node.x(),
            y: node.y(),
          });
        }}
        onTransformEnd={(e) => {
          const node = shapeRef.current;
          const scaleX = node.scaleX();
          const scaleY = node.scaleY();

          // Reset scale and apply to dimensions
          node.scaleX(1);
          node.scaleY(1);

          onTransformEnd?.({
            x: node.x(),
            y: node.y(),
            width: Math.max(5, node.width() * scaleX),
            height: Math.max(5, node.height() * scaleY),
            rotation: node.rotation(),
            scaleX: 1,
            scaleY: 1,
          });
        }}
      />
      {isSelected && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => {
            // Limit minimum size
            if (newBox.width < 5 || newBox.height < 5) {
              return oldBox;
            }
            return newBox;
          }}
        />
      )}
    </>
  );
}
