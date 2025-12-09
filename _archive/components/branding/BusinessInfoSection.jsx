import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";

/**
 * Business Info Section
 *
 * Displays and manages business name, description, and location
 */
export default function BusinessInfoSection({ businessData, onChange }) {
  return (
    <div className="mb-12 max-w-5xl">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Business info</h2>
      </div>
      <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
        <div className="space-y-6">
          <AutoResizeTextarea
            label="Business name"
            value={businessData.name}
            onChange={(e) => onChange("name", e.target.value)}
            placeholder="Enter your business name..."
          />
          <AutoResizeTextarea
            label="Business description"
            value={businessData.description}
            onChange={(e) => onChange("description", e.target.value)}
            placeholder="What does your business do?..."
          />
          <AutoResizeTextarea
            label="Business location"
            value={businessData.location}
            onChange={(e) => onChange("location", e.target.value)}
            placeholder="Physical address or 'online business'..."
          />
        </div>
      </div>
    </div>
  );
}
