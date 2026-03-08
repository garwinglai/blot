"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";

const STATUS_STYLES = {
  draft: "bg-slate/10 text-slate",
  approved: "bg-emerald/10 text-emerald",
  pushed: "bg-plum/10 text-plum",
};

export default function BriefSummary({ plan, data, logoUrl, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState("");

  const pd = data || plan?.plan_data || {};
  const status = plan?.status || "draft";
  const name = pd.campaign_name || "Campaign Plan";
  const hypothesis = pd.hypothesis;

  function startEditing() {
    setDraft(hypothesis || "");
    setEditing(true);
  }

  async function handleSave() {
    if (!onUpdate || saving) return;
    setSaving(true);
    await onUpdate({ hypothesis: draft });
    setSaving(false);
    setEditing(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-medium text-ink">Brand Context</h4>
        {!editing && (
          <button type="button" onClick={startEditing} className="text-slate hover:text-ink transition-colors">
            <PencilSquareIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2.5 mb-3">
        {logoUrl && (
          <img src={logoUrl} alt="Brand logo" className="w-8 h-8 rounded-lg object-contain shrink-0" />
        )}
        <h2 className="text-2xl font-semibold text-ink">{name}</h2>
        <span
          className={`text-[11px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${
            STATUS_STYLES[status] || STATUS_STYLES.draft
          }`}
        >
          {status}
        </span>
      </div>

      {editing ? (
        <div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-slate/20 px-3 py-2 text-base text-ink/80 leading-relaxed resize-none focus:outline-none focus:ring-1 focus:ring-plum/40"
          />
          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-1.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              className="px-3 py-1.5 text-sm font-medium rounded-lg text-slate hover:text-ink transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        hypothesis && (
          <p className="text-base text-ink/80 leading-relaxed">{hypothesis}</p>
        )
      )}
    </div>
  );
}
