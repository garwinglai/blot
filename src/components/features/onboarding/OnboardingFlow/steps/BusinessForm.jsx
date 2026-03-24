"use client";

import { useState } from "react";
import IndustryDropdown from "@/components/features/brand/BusinessContextSection/IndustryDropdown";

export default function BusinessForm({ business, setBusiness, hasSource }) {
  const [improving, setImproving] = useState(false);
  const update = (field, value) => setBusiness((prev) => ({ ...prev, [field]: value }));

  const handleImprove = async () => {
    if (!business.description.trim()) return;
    setImproving(true);
    try {
      const res = await fetch("/api/onboarding/improve-description", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: business.description,
          business_name: business.name,
          industry: business.industry,
        }),
      });
      if (res.ok) {
        const { improved_description } = await res.json();
        if (improved_description?.trim()) {
          update("description", improved_description);
        }
      }
    } catch {
      // Silent fail — user keeps original description
    }
    setImproving(false);
  };

  return (
    <div className="space-y-4 text-left">
      <div>
        <label className="block text-sm font-medium text-slate mb-1">Business name</label>
        <input
          type="text"
          value={business.name}
          onChange={(e) => update("name", e.target.value)}
          placeholder="Your business name"
          className="w-full px-4 py-3 rounded-lg border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate mb-1">Industry</label>
        <IndustryDropdown value={business.industry} onChange={(val) => update("industry", val)} />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-sm font-medium text-slate">Description</label>
          {business.description.trim() && (
            <button
              type="button"
              onClick={handleImprove}
              disabled={improving}
              className="text-xs text-plum hover:text-plum/80 font-medium disabled:opacity-50 transition-colors"
            >
              {improving ? "Improving..." : "Improve with AI"}
            </button>
          )}
        </div>
        <textarea
          value={business.description}
          onChange={(e) => update("description", e.target.value)}
          placeholder="What does your business do?"
          rows={3}
          className="w-full px-4 py-3 rounded-lg border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20 resize-none"
        />
      </div>
    </div>
  );
}
