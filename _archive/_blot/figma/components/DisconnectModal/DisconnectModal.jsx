"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

// Integration metadata for display
const INTEGRATION_INFO = {
  figma: {
    name: "Figma",
    logo: "/integrations/colour/figma_colour.png",
  },
  // Add more integrations here as they're added
};

function IntegrationCheckbox({ provider, isSelected, onChange }) {
  const info = INTEGRATION_INFO[provider] || {
    name: provider,
    logo: null,
  };

  return (
    <label className="flex items-center gap-3 p-3 rounded-md hover:bg-silver/30 cursor-pointer transition-colors">
      <input
        type="checkbox"
        checked={isSelected}
        onChange={(e) => onChange(provider, e.target.checked)}
        className="w-4 h-4 rounded border-silver text-ink focus:ring-ink accent-ink"
      />
      {info.logo ? (
        <img
          src={info.logo}
          alt={info.name}
          className="w-8 h-8 object-contain"
        />
      ) : (
        <div className="w-8 h-8 rounded bg-silver/30 flex items-center justify-center">
          <span className="text-xs text-slate">{info.name[0]}</span>
        </div>
      )}
      <span className="text-sm text-ink">{info.name}</span>
    </label>
  );
}

export default function DisconnectModal({
  isOpen,
  onClose,
  integrations = [],
  onDisconnect,
  disconnecting,
}) {
  const [selected, setSelected] = useState([]);

  if (!isOpen) return null;

  const handleToggle = (provider, isChecked) => {
    if (isChecked) {
      setSelected((prev) => [...prev, provider]);
    } else {
      setSelected((prev) => prev.filter((p) => p !== provider));
    }
  };

  const handleDisconnect = async () => {
    if (selected.length === 0) return;
    try {
      await onDisconnect(selected);
      setSelected([]);
      onClose();
    } catch {
      // Error handled in parent
    }
  };

  return (
    <div className="fixed inset-0 bg-ink/80 flex items-center justify-center z-[100] p-4">
      <div className="bg-paper rounded-md w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-silver/30">
          <h2 className="text-lg font-semibold text-ink">Disconnect accounts</h2>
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
          <p className="text-sm text-slate mb-4">
            Select accounts to disconnect:
          </p>

          <div className="space-y-1">
            {integrations.map((integration) => (
              <IntegrationCheckbox
                key={integration.provider}
                provider={integration.provider}
                isSelected={selected.includes(integration.provider)}
                onChange={handleToggle}
              />
            ))}
          </div>

          {selected.length > 0 && (
            <p className="text-xs text-slate/70 mt-4">
              This will also remove any synced brand assets from these accounts.
            </p>
          )}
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
            onClick={handleDisconnect}
            disabled={selected.length === 0 || disconnecting}
            className="px-4 py-2 text-sm bg-apricot text-paper rounded-md hover:bg-apricot/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {disconnecting ? "Disconnecting..." : "Disconnect"}
          </button>
        </div>
      </div>
    </div>
  );
}
