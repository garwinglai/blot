"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import ColorTile from "./ColorTile";

export default function SortableColorTile({ id, ...props }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    // Only apply transition while dragging - makes drop instant (no glitch-back)
    transition: isDragging ? transition : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <ColorTile {...props} isDragging={isDragging} />
    </div>
  );
}
