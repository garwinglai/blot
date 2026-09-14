"use client";

import { useState } from "react";
import { SelectDropdown, Button, Input } from "@/components/ui";

/**
 * Which saved sweep you are looking at, plus creating and removing them.
 *
 * Deleting a list keeps the businesses. Only membership rows cascade, so the
 * advertisers and their outreach ticks survive. The confirm text says so.
 */
export default function ListPicker({ lists, activeId, onSelect, onCreate, onDelete, busy }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  const active = lists.find((l) => l.id === activeId);

  const submit = () => {
    onCreate(name);
    setName("");
    setNaming(false);
  };

  if (naming) {
    return (
      <div className="flex items-center gap-2 mb-4">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Name this sweep, e.g. Med spas September"
          autoFocus
          className="max-w-xs"
        />
        <Button size="sm" onClick={submit}>Create</Button>
        <button type="button" onClick={() => setNaming(false)} className="text-sm text-slate hover:text-ink">
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <SelectDropdown
        size="sm"
        value={activeId || ""}
        onChange={onSelect}
        options={lists.map((l) => ({ key: l.id, label: `${l.name} (${l.size.toLocaleString()})` }))}
        className="min-w-[16rem]"
      />
      <Button size="sm" variant="secondary" onClick={() => setNaming(true)} disabled={busy}>
        New list
      </Button>
      {active && lists.length > 1 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete the list "${active.name}"?\n\nThe businesses and everything you ticked stay — only this grouping goes.`)) {
              onDelete(active.id);
            }
          }}
          className="text-sm text-slate hover:text-ink underline underline-offset-2 disabled:opacity-40"
        >
          Delete list
        </button>
      )}
    </div>
  );
}
