"use client";

import { RectangleGroupIcon } from "@heroicons/react/24/outline";
import EmptyState from "@/components/ui/EmptyState/EmptyState";

/**
 * Ad templates — the tab, before the thing.
 *
 * ⚠️ IT IS DELIBERATELY EMPTY AND DELIBERATELY HONEST. The tab exists so the shape
 * of the Creatives panel is settled while the templates themselves are built; what
 * it must not do is imply there is something here to find. No fake rows, no
 * disabled controls, no "coming soon" badge on a grid of placeholders.
 */
export default function AdTemplatesTab() {
  return (
    <EmptyState
      icon={<RectangleGroupIcon className="h-8 w-8" />}
      title="Templates are on the way"
      description="Layouts you can drop a product and a headline into, so a new ad starts from something that already works. Nothing to show here yet."
    />
  );
}
