import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";

export default function BrandGuidelinesSection({ guidelines, onGuidelineChange }) {
  return (
    <div className="max-w-5xl">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Brand guidelines</h2>
      </div>
      <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
        <div className="space-y-6">
          <AutoResizeTextarea
            label="Brand voice"
            value={guidelines.brandVoice}
            onChange={(e) => onGuidelineChange("brandVoice", e.target.value)}
            placeholder="Friendly, approachable, and empowering—we speak like a helpful guide..."
          />
          <AutoResizeTextarea
            label="Target audience"
            value={guidelines.targetAudience}
            onChange={(e) => onGuidelineChange("targetAudience", e.target.value)}
            placeholder="Small business owners aged 25-45 looking to grow their online presence..."
          />
          <AutoResizeTextarea
            label="Key messaging"
            value={guidelines.keyMessaging}
            onChange={(e) => onGuidelineChange("keyMessaging", e.target.value)}
            placeholder="Affordable AI-powered marketing that saves time and drives real results..."
          />
        </div>
      </div>
    </div>
  );
}
