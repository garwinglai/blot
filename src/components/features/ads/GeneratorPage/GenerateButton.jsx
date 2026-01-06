"use client";

import { Button } from "@/components/ui";

/**
 * Button to trigger ad generation
 */
export default function GenerateButton({ onClick, disabled, isLoading }) {
  const handleClick = (e) => {
    e.preventDefault();
    onClick?.();
  };

  return (
    <Button
      type="button"
      variant="primary"
      onClick={handleClick}
      disabled={disabled || isLoading}
      className="w-full sm:w-auto"
    >
      {isLoading ? "Generating..." : "Generate Ad"}
    </Button>
  );
}
