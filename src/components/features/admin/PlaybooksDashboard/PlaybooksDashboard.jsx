"use client";

import DashboardStats from "./DashboardStats";
import PlaybookCard from "./PlaybookCard";

export default function PlaybooksDashboard({ playbooks }) {
  return (
    <div className="max-w-4xl">
      <h1 className="text-lg font-medium text-ink mb-1">Playbooks</h1>
      <p className="text-sm text-slate mb-6">
        Monitor review status, sources, and values across {playbooks.length} playbooks.
      </p>

      <DashboardStats playbooks={playbooks} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {playbooks.map((p) => (
          <PlaybookCard key={p.slug} playbook={p} />
        ))}
      </div>
    </div>
  );
}
