"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

/**
 * Button to add a new text layer to the ad
 */
export default function AddTextButton({ adId, onLayerAdded }) {
  const [isAdding, setIsAdding] = useState(false);

  const handleAddText = async () => {
    if (!adId || isAdding) return;

    setIsAdding(true);
    try {
      const response = await fetch(`/api/ads/${adId}/layers/add-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: "New Text",
          x: 100,
          y: 100,
          style: {
            fontSize: 32,
            fontWeight: "600",
            fill: "#1a1a1a",
          },
        }),
      });

      const data = await response.json();
      if (response.ok && data.layer) {
        onLayerAdded?.(data.layer);
      }
    } catch (err) {
      console.error("Failed to add text layer:", err);
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleAddText}
      disabled={isAdding}
      className="flex items-center gap-1.5"
    >
      <svg
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
        />
      </svg>
      <span>{isAdding ? "Adding..." : "Add Text"}</span>
    </Button>
  );
}
