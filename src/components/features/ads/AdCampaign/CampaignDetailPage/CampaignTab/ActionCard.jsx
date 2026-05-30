"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

const ACTION_LABELS = {
  kill_ad: "Pause underperforming ad",
  kill_adset: "Pause underperforming ad set",
  promote_winner: "Promote winning creative",
  scale_budget: "Increase budget",
  reduce_budget: "Reduce budget",
  refresh_creative: "Refresh creatives",
};

const SEVERITY_DOTS = {
  critical: "bg-red-600",
  warning: "bg-red-500",
  info: "bg-emerald-500",
};

export default function ActionCard({ action, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const label = ACTION_LABELS[action.action_type] || action.action_type;
  const dotColor = SEVERITY_DOTS[action.severity] || "bg-amber-500";

  const handleAction = async (status) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/lifecycle-actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId: action.id, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (status === "approved") setDone(true);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-lg border border-grape/40 bg-grape/10 px-4 py-3 text-xs text-coal">
        Done ✓
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate/10 bg-white/50 p-4">
      <div className="flex items-start gap-2.5 mb-3">
        <span className={`w-2 h-2 rounded-full shrink-0 mt-1 ${dotColor}`} />
        <div>
          <p className="text-sm font-medium text-ink">{label}</p>
          {action.reasoning && <p className="text-xs text-slate/60 mt-1">{action.reasoning}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => handleAction("dismissed")} disabled={loading}>
          Dismiss
        </Button>
        <Button variant="primary" size="sm" onClick={() => handleAction("approved")} loading={loading} disabled={loading}>
          Approve
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-red-500">{error} <button className="underline" onClick={() => handleAction("approved")}>Retry</button></p>}
    </div>
  );
}
