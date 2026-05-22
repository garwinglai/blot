"use client";

import { useState } from "react";
import { Input } from "@/components/ui";
import FieldHeader from "./FieldHeader";

/**
 * Restricted topics — chip input with a paired reason text per entry.
 * Stored as JSONB array of { topic, reason } objects (matches the
 * branding.restricted_topics schema from Phase 1).
 *
 * UI:
 *   - Row 1: topic input + reason input + Add button
 *   - List below: chips of { topic — reason }, each removable
 */
export default function RestrictedTopicsField({ items = [], onChange }) {
  const [topic, setTopic] = useState("");
  const [reason, setReason] = useState("");

  function add() {
    const t = topic.trim();
    const r = reason.trim();
    if (!t) return;
    if (items.some((it) => (it?.topic || "").toLowerCase() === t.toLowerCase())) {
      setTopic("");
      setReason("");
      return;
    }
    onChange([...items, { topic: t, reason: r || null }]);
    setTopic("");
    setReason("");
  }

  function handleKey(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  function remove(t) {
    onChange(items.filter((it) => it?.topic !== t));
  }

  return (
    <div>
      <FieldHeader
        title="Restricted topics"
        description="Topics or competitors Blot must NOT mention in creatives. Compliance only, not taste."
      />
      <div className="flex gap-2 items-start mb-2 max-w-2xl">
        <Input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Topic (e.g. weight-loss claims)"
          className="flex-1"
        />
        <Input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Reason (e.g. no FDA backing)"
          className="flex-1"
        />
        <button
          type="button"
          onClick={add}
          disabled={!topic.trim()}
          className="text-[12px] bg-plum text-white px-3 py-2 rounded-md hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          Add
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        {items.map((it) => (
          <div
            key={it.topic}
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50/50 border border-amber-200/60 rounded-md text-sm max-w-2xl"
          >
            <span className="font-medium text-ink">{it.topic}</span>
            {it.reason && <span className="text-slate text-xs">— {it.reason}</span>}
            <button
              type="button"
              onClick={() => remove(it.topic)}
              className="text-slate hover:text-apricot ml-auto"
              aria-label={`Remove ${it.topic}`}
            >
              ×
            </button>
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-[11px] text-slate/60">
            Optional. Add any topic Blot should never mention (regulatory, legal, brand safety).
          </p>
        )}
      </div>
    </div>
  );
}
