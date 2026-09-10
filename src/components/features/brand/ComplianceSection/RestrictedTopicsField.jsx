"use client";

import { useState } from "react";
import { Input, useFieldsReadOnly } from "@/components/ui";
import FieldHeader from "../BrandFeedstockSection/FieldHeader";

/**
 * Stored as JSONB array of { topic, reason } per branding schema.
 */
export default function RestrictedTopicsField({ items = [], onChange }) {
  const [topic, setTopic] = useState("");
  const readOnly = useFieldsReadOnly();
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
      <FieldHeader title="Restricted topics" />
      {/* ⚠️ HIDDEN, NOT DISABLED, WHEN READ-ONLY. A composer that ignores what
          you type invites the click and then does nothing. See ReadOnlyFields. */}
      {!readOnly && (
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
          placeholder="Reason (optional)"
          className="flex-1"
        />
        <button
          type="button"
          onClick={add}
          disabled={!topic.trim()}
          className="text-xs bg-plum text-on-plum px-3 py-2 rounded-md hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
        >
          Add
        </button>
      </div>
      )}
      <div className="flex flex-col gap-1.5">
        {items.map((it) => (
          <div
            key={it.topic}
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-apricot/10 rounded-md text-sm max-w-2xl"
          >
            <span className="font-medium text-ink">{it.topic}</span>
            {it.reason && <span className="text-slate text-xs">{it.reason}</span>}
            {!readOnly && (
              <button
                type="button"
                onClick={() => remove(it.topic)}
                className="text-slate hover:text-apricot ml-auto"
                aria-label={`Remove ${it.topic}`}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
