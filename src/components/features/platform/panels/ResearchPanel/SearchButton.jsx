"use client";

/**
 * The Search button that sits inside a search field.
 *
 * ⚠️ IT EXISTS BECAUSE ENTER IS NOT AN AFFORDANCE. Both boxes have always run on
 * submit, and submit was a keypress nobody was told about — worst on a surface
 * that opens ALREADY filled in, where an owner edits the phrase and then waits
 * for a grid that is never coming.
 *
 * ⚠️ INSIDE THE FIELD, NOT BESIDE IT. Beside it, on a panel this narrow, it is a
 * fifth control competing with three filters for one wrapping row — and the
 * first thing to wrap is the field itself. Inside, it costs no row space and
 * says which box it belongs to, which matters now that there are two of them.
 *
 * ⚠️ `type` FOLLOWS `onClick`, AND GETTING IT WRONG IS SILENT. Both boxes live in
 * one form: a button with no explicit type defaults to submit, so the business
 * box's button would run the KEYWORD box's stale phrase instead of looking up a
 * brand. No handler means submit (the keyword box); a handler means an ordinary
 * button that does its own thing.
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
