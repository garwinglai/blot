"use client";

import { useMemo } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import SortableColorTile from "./SortableColorTile";
import ColorTile from "./ColorTile";
import { migrateColors } from "@/utils/colorName";

export default function BrandColorsSection({ colors: rawColors, onUpdate }) {
  // Migrate old role-based format to new order-based format
  const colors = useMemo(() => migrateColors(rawColors || []), [rawColors]);

  // Generate stable IDs for sortable items
  // Using index-based IDs since hex could be duplicated
  const itemIds = useMemo(
    () => colors.map((_, index) => `color-${index}`),
    [colors]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Require 8px movement before drag starts
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = itemIds.indexOf(active.id);
      const newIndex = itemIds.indexOf(over.id);
      const newColors = arrayMove(colors, oldIndex, newIndex);
      onUpdate(newColors);
    }
  };

  const handleAdd = (hex) => {
    onUpdate([...colors, { hex }]);
  };

  const handleDelete = (index) => {
    const newColors = colors.filter((_, i) => i !== index);
    onUpdate(newColors);
  };

  const handleColorChange = (index, hex) => {
    const newColors = colors.map((c, i) => (i === index ? { hex } : c));
    onUpdate(newColors);
  };

  // Determine which slots to render
  const showAddTile = colors.length < 5;
  const addTileSlot = colors.length; // Next available slot

  // Split into rows
  const row1Slots = [0, 1]; // Large tiles
  const row2Slots = [2, 3, 4]; // Small tiles

  const renderSlot = (slotIndex) => {
    const color = colors[slotIndex];

    // If this slot has a color, render sortable tile
    if (color) {
      return (
        <SortableColorTile
          key={itemIds[slotIndex]}
          id={itemIds[slotIndex]}
          color={color}
          slotIndex={slotIndex}
          onColorChange={handleColorChange}
          onDelete={handleDelete}
        />
      );
    }

    // If this is the add tile slot
    if (showAddTile && slotIndex === addTileSlot) {
      return (
        <ColorTile
          key="add-tile"
          slotIndex={slotIndex}
          isAddTile
          onAdd={handleAdd}
        />
      );
    }

    // Empty slot (shouldn't happen normally)
    return null;
  };

  // Render all slots for a row, filtering out nulls
  const renderRow = (slots) => {
    return slots.map(renderSlot).filter(Boolean);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={itemIds} strategy={rectSortingStrategy}>
        <div className="space-y-4">
          {/* Row 1: Slots 0-1 (large tiles) */}
          <div className="flex gap-4">{renderRow(row1Slots)}</div>

          {/* Row 2: Slots 2-4 (small tiles) - only show if we have colors in these slots OR add tile belongs here */}
          {(colors.length > 2 || addTileSlot >= 2) && (
            <div className="flex gap-3">{renderRow(row2Slots)}</div>
          )}

          {/* Helper text - only show when there are colors to reorder */}
          {colors.length > 1 && (
            <p className="text-xs text-slate/50 mt-4">Drag to reorder</p>
          )}
        </div>
      </SortableContext>
    </DndContext>
  );
}
