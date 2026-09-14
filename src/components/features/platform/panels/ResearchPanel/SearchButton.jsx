"use client";

/**
 * The Search button that sits inside a search field, because Enter alone is not
 * discoverable. Inside the field it costs no row space on a narrow panel and
 * shows which box it belongs to.
 *
 * ⚠️ `type` follows `onClick`. Both boxes live in one form, so a button with no
 * handler submits it (the keyword box) and one with a handler is an ordinary
 * button (the business box). A wrong type silently runs the keyword box's phrase.
 */
import { Button } from "@/components/ui";

export default function SearchButton({ onClick = null, disabled = false, busy = false }) {
  return (
    <Button
      type={onClick ? "button" : "submit"}
      onClick={onClick || undefined}
      disabled={disabled}
      size="xs"
      className="absolute right-1 top-1/2 -translate-y-1/2"
    >
      {busy ? "Searching…" : "Search"}
    </Button>
  );
}
