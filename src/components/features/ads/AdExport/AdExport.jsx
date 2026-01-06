"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { XMarkIcon } from "@heroicons/react/24/outline";
import FormatSelector from "./FormatSelector";
import QualitySlider from "./QualitySlider";

/**
 * Export modal for downloading the final ad
 */
export default function AdExport({ isOpen, onClose, onExport, adId }) {
  const [format, setFormat] = useState("png");
  const [quality, setQuality] = useState(90);
  const [scale, setScale] = useState(2);
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      await onExport({
        format,
        quality: format === "png" ? 100 : quality,
        scale,
        filename: `ad-${adId}.${format}`,
      });
      onClose();
    } catch (err) {
      console.error("Export failed:", err);
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-silver/20">
          <h2 className="text-lg font-semibold text-ink">Export Ad</h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-silver/20 transition-colors"
          >
            <XMarkIcon className="w-5 h-5 text-slate" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-6">
          <FormatSelector
            value={format}
            onChange={setFormat}
            disabled={isExporting}
          />

          <QualitySlider
            value={quality}
            onChange={setQuality}
            disabled={isExporting}
            showQuality={format !== "png"}
          />

          {/* Scale */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-ink">Resolution</label>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((s) => (
                <button
                  key={s}
                  onClick={() => setScale(s)}
                  disabled={isExporting}
                  className={`py-2 rounded-lg border text-sm font-medium transition-colors ${
                    scale === s
                      ? "border-azure bg-azure/5 text-azure"
                      : "border-silver/30 text-slate hover:border-silver"
                  } disabled:opacity-50`}
                >
                  {s}x
                </button>
              ))}
            </div>
            <p className="text-xs text-slate">
              Higher resolution = larger file size
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-4 border-t border-silver/20 bg-silver/5">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleExport}
            disabled={isExporting}
            className="flex-1"
          >
            {isExporting ? "Exporting..." : "Download"}
          </Button>
        </div>
      </div>
    </div>
  );
}
