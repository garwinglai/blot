"use client";

import { useState, useEffect } from "react";
import { HexColorPicker, HexColorInput } from "react-colorful";
import { XMarkIcon } from "@heroicons/react/24/outline";

const COLOR_ROLES = [
  { value: "primary", label: "Primary", defaultUsage: "Buttons, CTAs, Links" },
  { value: "secondary", label: "Secondary", defaultUsage: "Supporting elements, Secondary actions" },
  { value: "accent", label: "Accent", defaultUsage: "Highlights, Emphasis" },
  { value: "neutral", label: "Neutral", defaultUsage: "Backgrounds, Borders, Text" },
];

export default function ColorPickerModal({
  isOpen,
  onClose,
  onSave,
  initialColor = "#3B82F6",
  existingColor = null,
}) {
  const [color, setColor] = useState(initialColor);
  const [role, setRole] = useState("primary");
  const [usage, setUsage] = useState("");

  // Load existing color data for editing
  useEffect(() => {
    if (existingColor) {
      setColor(existingColor.hex);
      setRole(existingColor.role || "primary");
      setUsage(existingColor.usage || "");
    } else {
      setColor(initialColor);
      setRole("primary");
      const defaultUsage = COLOR_ROLES.find(r => r.value === "primary")?.defaultUsage || "";
      setUsage(defaultUsage);
    }
  }, [existingColor, initialColor, isOpen]);

  // Update usage when role changes
  const handleRoleChange = (newRole) => {
    setRole(newRole);
    // Only update usage if it's empty or matches a default usage
    const isDefaultUsage = COLOR_ROLES.some(r => r.defaultUsage === usage);
    if (!usage || isDefaultUsage) {
      const newDefaultUsage = COLOR_ROLES.find(r => r.value === newRole)?.defaultUsage || "";
      setUsage(newDefaultUsage);
    }
  };

  const handleSave = () => {
    const colorData = {
      id: existingColor?.id || Date.now(),
      hex: color.toUpperCase(),
      rgb: hexToRgb(color),
      role: role,
      usage: usage.trim() || COLOR_ROLES.find(r => r.value === role)?.defaultUsage || "",
    };

    onSave(colorData);
    handleClose();
  };

  const handleClose = () => {
    setColor(initialColor);
    setRole("primary");
    setUsage("");
    onClose();
  };

  // Convert hex to RGB
  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!result) return "0, 0, 0";
    return `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-light/20">
          <h2 className="text-xl font-light text-bg-dark">
            {existingColor ? "Edit color" : "Add color"}
          </h2>
          <button
            onClick={handleClose}
            className="p-1 hover:bg-neutral-light/20 rounded-full transition-colors"
          >
            <XMarkIcon className="w-5 h-5 text-neutral-dark" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-6 space-y-6">
          {/* Color Picker */}
          <div className="flex flex-col items-center">
            <div className="w-full max-w-[280px]">
              <HexColorPicker color={color} onChange={setColor} />
            </div>

            {/* Color Preview */}
            <div className="mt-6 flex items-center gap-4 w-full">
              <div
                className="w-24 h-24 rounded-xl shadow-md border-2 border-neutral-light/30"
                style={{ backgroundColor: color }}
              />
              <div className="flex-1">
                <label className="block text-xs font-medium text-neutral-dark mb-2">
                  Hex code
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-neutral-dark text-lg">#</span>
                  <HexColorInput
                    color={color}
                    onChange={setColor}
                    className="flex-1 px-4 py-2.5 border border-neutral-light rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                    prefixed={false}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Color Role */}
          <div>
            <label className="block text-sm font-medium text-bg-dark mb-2">
              Color role
            </label>
            <select
              value={role}
              onChange={(e) => handleRoleChange(e.target.value)}
              className="w-full px-4 py-2.5 border border-neutral-light rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
            >
              {COLOR_ROLES.map((roleOption) => (
                <option key={roleOption.value} value={roleOption.value}>
                  {roleOption.label}
                </option>
              ))}
            </select>
          </div>

          {/* Usage Description */}
          <div>
            <label className="block text-sm font-medium text-bg-dark mb-2">
              Usage
            </label>
            <input
              type="text"
              value={usage}
              onChange={(e) => setUsage(e.target.value)}
              placeholder="e.g. Buttons, CTAs, Links"
              className="w-full px-4 py-2.5 border border-neutral-light rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
            <p className="text-xs text-neutral-dark mt-1.5">
              Where this color will be used in your marketing
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-neutral-light/20">
          <button
            onClick={handleClose}
            className="px-6 py-2 text-sm font-light text-neutral-dark hover:bg-neutral-light/20 rounded-full transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2 text-sm font-light bg-bg-dark text-white rounded-full hover:bg-bg-dark/90 transition-colors"
          >
            {existingColor ? "Update" : "Add color"}
          </button>
        </div>
      </div>
    </div>
  );
}

