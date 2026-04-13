"use client";

import { Input, TextArea, SectionHeader } from "@/components/ui";
import IndustryDropdown from "./IndustryDropdown";
import BusinessTypeDropdown from "./BusinessTypeDropdown";

function ScrapeGapBanner() {
  return (
    <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <p className="font-medium">Some fields couldn&apos;t be filled automatically</p>
      <p className="mt-0.5 text-amber-700">
        We weren&apos;t able to find enough information from your website. Please fill out the empty fields below manually.
      </p>
    </div>
  );
}

function FieldSkeleton({ tall = false }) {
  return <div className={`w-full rounded-lg bg-silver/30 animate-pulse ${tall ? "h-24" : "h-10"}`} />;
}

export default function BusinessContextSection({ business, onUpdate, isGapFilling = false }) {
  const handleChange = (field, value) => {
    onUpdate({ ...business, [field]: value });
  };

  const hasScraped = !!business?.source_url;
  const hasMissingFields =
    !business?.business_description?.trim() ||
    !business?.target_audience?.trim() ||
    !business?.industry?.trim();
  const showGapBanner = hasScraped && hasMissingFields && !isGapFilling;

  const showSkeleton = (field) => isGapFilling && !business?.[field]?.trim();

  return (
    <div>
      {showGapBanner && <ScrapeGapBanner />}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      {/* Left Column: Name + Description */}
      <div className="space-y-6">
        <div>
          <SectionHeader label="Business Name" subtitle="What's your brand called?" />
          {showSkeleton("business_name") ? <FieldSkeleton /> : (
            <Input
              value={business?.business_name || ""}
              onChange={(e) => handleChange("business_name", e.target.value)}
              placeholder="Acme Inc."
            />
          )}
        </div>

        <div>
          <SectionHeader label="Business Type" subtitle="How your business operates" />
          {showSkeleton("business_type") ? <FieldSkeleton /> : (
            <BusinessTypeDropdown
              value={business?.business_type || ""}
              onChange={(value) => handleChange("business_type", value)}
            />
          )}
        </div>

        <div>
          <SectionHeader label="Description" subtitle="The elevator pitch" />
          {showSkeleton("business_description") ? <FieldSkeleton tall /> : (
            <TextArea
              value={business?.business_description || ""}
              onChange={(e) => handleChange("business_description", e.target.value)}
              placeholder="We help businesses do amazing things..."
              rows={3}
            />
          )}
        </div>
      </div>

      {/* Right Column: Industry + Audience */}
      <div className="space-y-6">
        <div>
          <SectionHeader label="Industry" subtitle="What space are you in?" />
          {showSkeleton("industry") ? <FieldSkeleton /> : (
            <IndustryDropdown
              value={business?.industry || ""}
              onChange={(value) => handleChange("industry", value)}
            />
          )}
        </div>

        <div>
          <SectionHeader label="Audience" subtitle="Who are you talking to?" />
          {showSkeleton("target_audience") ? <FieldSkeleton tall /> : (
            <TextArea
              value={business?.target_audience || ""}
              onChange={(e) => handleChange("target_audience", e.target.value)}
              placeholder="Small business owners, busy professionals..."
              rows={3}
            />
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
