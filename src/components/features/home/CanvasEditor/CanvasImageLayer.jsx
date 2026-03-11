"use client";

import { useRef, useEffect } from "react";
import { Image, Transformer } from "react-konva";
import useImage from "use-image";

export default function CanvasImageLayer({ layer, isSelected, onSelect, onTransformEnd, onDragEnd }) {
  const [image] = useImage(layer.image_url, "anonymous");
  const shapeRef = useRef(null);
  const transformerRef = useRef(null);

  useEffect(() => {
    if (isSelected && transformerRef.current && shapeRef.current) {
      transformerRef.current.nodes([shapeRef.current]);
      transformerRef.current.getLayer().batchDraw();
    }
  }, [isSelected]);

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
          onDragEnd?.({ ...transform, x: node.x(), y: node.y() });
        }}
        onTransformEnd={() => {
          const node = shapeRef.current;
          const sx = node.scaleX();
          const sy = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          onTransformEnd?.({
            x: node.x(),
            y: node.y(),
            width: Math.max(5, node.width() * sx),
            height: Math.max(5, node.height() * sy),
            rotation: node.rotation(),
            scaleX: 1,
            scaleY: 1,
          });
        }}
      />
      {isSelected && (
        <Transformer
          ref={transformerRef}
          boundBoxFunc={(oldBox, newBox) => (newBox.width < 5 || newBox.height < 5 ? oldBox : newBox)}
        />
      )}
    </>
  );
}
