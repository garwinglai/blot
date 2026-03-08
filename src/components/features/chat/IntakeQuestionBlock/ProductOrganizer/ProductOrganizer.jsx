"use client";

import { PlusIcon } from "@heroicons/react/24/solid";
import ProductGroup from "./ProductGroup";
import BudgetCounter from "./BudgetCounter";

/**
 * Layout wrapper for product groups — DndContext lives in IntakeProductCard.
 */
export default function ProductOrganizer({
  groups,
  imageMap,
  onAddGroup,
  onRemoveGroup,
  onRenameGroup,
  onRemoveImage,
  onNativeDrop,
  budgetCents,
  groupCount,
  imageCount,
}) {
  const isOnly = groups.length <= 1;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <BudgetCounter groupCount={groupCount} budgetCents={budgetCents} imageCount={imageCount} />
        <button
          type="button"
          onClick={onAddGroup}
          className="flex items-center gap-1 text-[11px] text-plum hover:text-plum/80 transition-colors"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          Add product
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {groups.map((group) => (
          <ProductGroup
            key={group.id}
            group={group}
            images={group.imageIds.map((id) => imageMap.get(id)).filter(Boolean)}
            onRename={onRenameGroup}
            onRemove={onRemoveGroup}
            onRemoveImage={onRemoveImage}
            onNativeDrop={onNativeDrop}
            isOnly={isOnly}
          />
        ))}
      </div>
    </div>
  );
}
