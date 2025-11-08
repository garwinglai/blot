import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";

export default function BrandGuidelinesSection({ guidelines, onGuidelineChange }) {
  return (
    <div className="max-w-5xl mb-8">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Brand guidelines</h2>
      </div>
      <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
        <div className="space-y-6">
          <AutoResizeTextarea
            label="Target audience / demographics"
            value={guidelines.targetAudience}
            onChange={(e) => onGuidelineChange("targetAudience", e.target.value)}
            placeholder="Small business owners aged 25-45, professionals in tech industry..."
          />
          <AutoResizeTextarea
            label="Target locations / markets"
            value={guidelines.targetLocations}
            onChange={(e) =>
              onGuidelineChange("targetLocations", e.target.value)
            }
            placeholder="Global, USA, California, San Francisco Bay Area..."
          />
          <AutoResizeTextarea
            label="Key messaging / value proposition"
            value={guidelines.keyMessaging}
            onChange={(e) => onGuidelineChange("keyMessaging", e.target.value)}
            placeholder="What problem do you solve? What value do you provide? What makes you different?..."
          />
        </div>
      </div>
    </div>
  );
}
