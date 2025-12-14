"use client";

import { useState, useEffect } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

// Parse file key from Figma URL
// Supports: figma.com/design/KEY/name, figma.com/file/KEY/name
function parseFileKeyFromUrl(url) {
  if (!url) return null;
  const match = url.match(/figma\.com\/(design|file)\/([a-zA-Z0-9]+)/);
  return match ? match[2] : null;
}

// Extract file name from URL (the part after the key)
function parseFileNameFromUrl(url) {
  if (!url) return null;
  const match = url.match(/figma\.com\/(design|file)\/[a-zA-Z0-9]+\/([^?]+)/);
  if (match && match[2]) {
    // URL decode and replace hyphens with spaces
    return decodeURIComponent(match[2]).replace(/-/g, " ");
  }
  return null;
}

export default function FigmaFilePicker({
  isOpen,
  onClose,
  syncing,
  onSync,
  selectedFileName,
  error,
}) {
  const [url, setUrl] = useState("");
  const [validationError, setValidationError] = useState(null);

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setUrl("");
      setValidationError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const fileKey = parseFileKeyFromUrl(url);
  const fileName = parseFileNameFromUrl(url) || "Figma file";
  const isValidUrl = !!fileKey;

  const handleSync = async () => {
    if (!fileKey) {
      setValidationError("Please enter a valid Figma file URL");
      return;
    }

    setValidationError(null);

    try {
      await onSync(fileKey, fileName);
      onClose();
    } catch {
      // Error is handled in hook
    }
  };

  const handleUrlChange = (e) => {
    setUrl(e.target.value);
    setValidationError(null);
  };

  return (
    <div className="fixed inset-0 bg-ink/80 flex items-center justify-center z-[100] p-4">
      <div className="bg-paper rounded-md w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-silver/30">
          <h2 className="text-lg font-semibold text-ink">One more step</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-silver/30 rounded-md transition-colors"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5 text-slate" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4">
          <div className="flex justify-center mb-4">
            <div className="w-12 h-12 rounded-full bg-grape/10 flex items-center justify-center">
              <img
                src="/integrations/colour/figma_colour.png"
                alt="Figma"
                className="w-6 h-6"
              />
            </div>
          </div>

          <p className="text-sm text-ink text-center mb-4">
            Paste your Figma file URL
          </p>

          {/* URL Input */}
          <div className="mb-4">
            <input
              type="url"
              value={url}
              onChange={handleUrlChange}
              placeholder="https://figma.com/design/..."
              className={`w-full px-3 py-2 text-sm border rounded-md bg-paper text-ink placeholder:text-slate/50 focus:outline-none focus:ring-2 focus:ring-grape/50 ${
                validationError ? "border-apricot" : "border-silver"
              }`}
              autoFocus
            />
            {validationError && (
              <p className="text-xs text-apricot mt-1">{validationError}</p>
            )}
            {url && isValidUrl && (
              <p className="text-xs text-grape mt-1">
                ✓ File detected: {fileName}
              </p>
            )}
            {url && !isValidUrl && !validationError && (
              <p className="text-xs text-slate/70 mt-1">
                Enter a URL like figma.com/design/ABC123/File-Name
              </p>
            )}
          </div>

          {/* Currently synced file */}
          {selectedFileName && (
            <p className="text-xs text-slate/70 mb-4">
              Currently synced: <span className="font-medium">{selectedFileName}</span>
            </p>
          )}

          {/* Error from sync */}
          {error && (
            <p className="text-xs text-apricot mb-4">{error}</p>
          )}

          {/* Explanation note */}
          <p className="text-xs text-slate/70 text-center leading-relaxed">
            Figma's API doesn't let apps browse your files, so we need the URL.
            <br />
            Sorry for the extra step!
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-silver/30">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate hover:text-ink transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSync}
            disabled={!isValidUrl || syncing}
            className="px-4 py-2 text-sm bg-grape text-paper rounded-md hover:bg-grape/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {syncing ? "Syncing..." : "Sync"}
          </button>
        </div>
      </div>
    </div>
  );
}
