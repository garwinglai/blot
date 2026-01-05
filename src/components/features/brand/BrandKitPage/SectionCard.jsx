"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import StatusBadge from "./StatusBadge";

export default function SectionCard({ label, status, isExpanded, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`
        flex-1 p-4 rounded-lg border text-left transition-all
        ${isExpanded
          ? "border-plum bg-plum/5"
          : "border-silver/30 hover:border-silver/50 bg-paper"
        }
      `}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-medium text-ink">{label}</span>
        <ChevronDownIcon
          className={`w-4 h-4 text-slate transition-transform duration-200 ${
            isExpanded ? "rotate-180" : ""
          }`}
        />
      </div>
      <StatusBadge status={status} />
    </button>
  );
}
