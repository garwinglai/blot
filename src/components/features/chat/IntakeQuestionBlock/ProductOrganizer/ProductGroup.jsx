"use client";

import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { XMarkIcon } from "@heroicons/react/24/solid";
import DraggableImage from "./DraggableImage";

/**
 * Single product group — droppable container with editable name.
 * Accepts both @dnd-kit drops (internal reorder) and native HTML5 drops (from assets sidebar).
 */
export default function ProductGroup({ group, images, onRename, onRemove, onRemoveImage, onNativeDrop, isOnly }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [nativeDragOver, setNativeDragOver] = useState(false);

  const { setNodeRef, isOver } = useDroppable({ id: group.id, data: { groupId: group.id } });

  const handleBlur = () => {
    setEditing(false);
    if (name.trim() && name !== group.name) onRename(group.id, name.trim());
    else setName(group.name);
  };

  const handleNativeDragOver = (e) => {
    if (!e.dataTransfer.types.includes("application/json")) return;
    e.preventDefault();
    setNativeDragOver(true);
  };

  const handleNativeDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setNativeDragOver(false);
  };

  const handleNativeDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setNativeDragOver(false);
    try {
      const parsed = JSON.parse(e.dataTransfer.getData("application/json"));
      if (parsed?.id && onNativeDrop) onNativeDrop(group.id, parsed);
    } catch { /* ignore non-JSON drops */ }
  };

  const highlighted = isOver || nativeDragOver;

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col gap-1.5 p-2.5 rounded-lg border transition-colors ${
        highlighted ? "border-plum/40 bg-plum/5" : "border-slate/15 bg-paper"
      }`}
      onDragOver={handleNativeDragOver}
      onDragLeave={handleNativeDragLeave}
      onDrop={handleNativeDrop}
    >
      <div className="flex items-center justify-between">
        {editing ? (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={(e) => e.key === "Enter" && handleBlur()}
            autoFocus
            className="text-[13px] font-medium text-ink bg-transparent border-b border-plum/30 outline-none px-0 py-0 w-40"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-[13px] font-medium text-ink hover:text-plum transition-colors text-left"
          >
            {group.name}
            <span className="text-[11px] text-slate/40 ml-1.5">({images.length})</span>
          </button>
        )}
        {!isOnly && (
          <button
            type="button"
            onClick={() => onRemove(group.id)}
            className="p-0.5 rounded hover:bg-slate/10 text-slate/30 hover:text-slate/60 transition-colors"
          >
            <XMarkIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <SortableContext items={group.imageIds} strategy={verticalListSortingStrategy}>
        {images.length > 0 ? (
          <div className="flex flex-col gap-1">
            {images.map((img) => (
              <DraggableImage key={img.id} image={img} groupId={group.id} onRemoveImage={onRemoveImage} />
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-center py-3 text-[11px] text-slate/40 border border-dashed border-slate/15 rounded-md">
            Drag images here
          </div>
        )}
      </SortableContext>
    </div>
  );
}
