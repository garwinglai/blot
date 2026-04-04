"use client";

import ProductGroup from "./ProductGroup";

/**
 * Layout wrapper for a single product's images — DndContext lives in IntakeProductCard.
 */
export default function ProductOrganizer({
  groups,
  imageMap,
  onRemoveImage,
  onNativeDrop,
  productName,
  onProductNameChange,
  imageStatus,
  onImageStatusChange,
}) {
  const group = groups[0];
  if (!group) return null;

  return (
    <div className="flex flex-col gap-2.5">
      <ProductGroup
        group={group}
        images={group.imageIds.map((id) => imageMap.get(id)).filter(Boolean)}
        productName={productName}
        onProductNameChange={onProductNameChange}
        onRemoveImage={onRemoveImage}
        onNativeDrop={onNativeDrop}
        imageStatus={imageStatus}
        onImageStatusChange={onImageStatusChange}
      />
    </div>
  );
}
