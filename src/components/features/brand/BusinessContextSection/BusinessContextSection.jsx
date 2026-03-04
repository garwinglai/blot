"use client";

import { Input, TextArea, SectionHeader } from "@/components/ui";
import IndustryDropdown from "./IndustryDropdown";

export default function BusinessContextSection({ business, onUpdate }) {
  const handleChange = (field, value) => {
    onUpdate({ ...business, [field]: value });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      {/* Left Column: Name + Description */}
      <div className="space-y-6">
        {/* Business Name */}
        <div>
          <SectionHeader label="Business Name" subtitle="What's your brand called?" />
          <Input
            value={business?.business_name || ""}
            onChange={(e) => handleChange("business_name", e.target.value)}
            placeholder="Acme Inc."
          />
        </div>

        {/* Business Description */}
        <div>
          <SectionHeader label="Description" subtitle="The elevator pitch" />
          <TextArea
            value={business?.business_description || ""}
            onChange={(e) => handleChange("business_description", e.target.value)}
            placeholder="We help businesses do amazing things..."
            rows={4}
          />
        </div>
      </div>

      {/* Right Column: Industry + Audience */}
      <div className="space-y-6">
        {/* Industry */}
        <div>
          <SectionHeader label="Industry" subtitle="What space are you in?" />
          <IndustryDropdown
            value={business?.industry || ""}
            onChange={(value) => handleChange("industry", value)}
          />
        </div>

        {/* Target Audience */}
        <div>
          <SectionHeader label="Audience" subtitle="Who are you talking to?" />
          <TextArea
            value={business?.target_audience || ""}
            onChange={(e) => handleChange("target_audience", e.target.value)}
            placeholder="Small business owners, busy professionals..."
            rows={4}
          />
        </div>

        {/* Profit Margin */}
        <div>
          <SectionHeader label="Profit Margin" subtitle="Average margin on your products" />
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              step="1"
              min="0"
              max="100"
              value={business?.profit_margin_percent ?? ""}
              onChange={(e) =>
                handleChange("profit_margin_percent", parseFloat(e.target.value) || null)
              }
              placeholder="e.g. 40"
              className="w-24"
            />
            <span className="text-sm text-slate">%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
