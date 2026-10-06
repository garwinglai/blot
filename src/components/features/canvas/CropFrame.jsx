"use client";

import { useRef, useEffect } from "react";
import { Rect, Transformer } from "react-konva";

const MIN = 16; // smallest allowed crop edge, in image px

// Clamp a crop rect to the image bounds and a minimum size.
function clampRect(r, iw, ih) {
  const width = Math.max(MIN, Math.min(r.width, iw));
  const height = Math.max(MIN, Math.min(r.height, ih));
  const x = Math.max(0, Math.min(r.x, iw - width));
  const y = Math.max(0, Math.min(r.y, ih - height));
  return { x, y, width, height };
}

/** The crop frame: a dim mask outside it and a draggable, resizable rect. */
export default function CropFrame({ image, cropRect, scale, onChange }) {
  const rectRef = useRef(null);
  const trRef = useRef(null);

  useEffect(() => {
    if (trRef.current && rectRef.current) {
      trRef.current.nodes([rectRef.current]);
      trRef.current.getLayer().batchDraw();
    }
  }, [cropRect]);

  const commitFromNode = () => {
    const node = rectRef.current;
    if (!node) return;
    const next = clampRect(
      { x: node.x(), y: node.y(), width: node.width() * node.scaleX(), height: node.height() * node.scaleY() },
      image.width,
      image.height,
    );
    node.scaleX(1);
    node.scaleY(1);
    node.setAttrs(next);
    onChange?.(next);
  };

  const r = cropRect;
  const dim = [
    { x: 0, y: 0, width: image.width, height: r.y },
    { x: 0, y: r.y + r.height, width: image.width, height: image.height - r.y - r.height },
    { x: 0, y: r.y, width: r.x, height: r.height },
    { x: r.x + r.width, y: r.y, width: image.width - r.x - r.width, height: r.height },
  ];

  return (
    <>
      {dim.map((d, i) => <Rect key={i} {...d} fill="rgba(20,20,20,0.55)" listening={false} />)}
      <Rect
        ref={rectRef}
        {...r}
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
  );
}
