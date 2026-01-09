"use client";

import { useState, useRef, useEffect } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";

/**
 * Inline editable text field
 * @param {string} value - Current text value
 * @param {function} onSave - Save handler (receives new value, should return sanitized value or throw)
 * @param {string} className - Additional classes for the container
 * @param {string} inputClassName - Additional classes for the input
 * @param {boolean} showPencil - Show pencil icon on hover (default: true)
 * @param {string} size - "sm" | "md" (default: "md")
 */
export default function EditableText({
  value,
  onSave,
  className = "",
  inputClassName = "",
  showPencil = true,
  size = "md",
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef(null);

  // Sync with external value changes
  useEffect(() => {
    if (!isEditing) {
      setEditValue(value);
    }
  }, [value, isEditing]);

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleClick = (e) => {
    e.stopPropagation();
    setEditValue(value);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (isSaving) return;

    if (editValue.trim() && editValue !== value) {
      setIsSaving(true);
      try {
        const sanitized = await onSave(editValue.trim());
        if (sanitized) setEditValue(sanitized);
      } catch {
        setEditValue(value);
      } finally {
        setIsSaving(false);
      }
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    } else if (e.key === "Escape") {
      setEditValue(value);
      setIsEditing(false);
    }
  };

  const sizes = {
    sm: { text: "text-xs", input: "px-1.5 py-0.5 text-xs", icon: "w-3 h-3" },
    md: { text: "text-sm", input: "px-2 py-1 text-sm", icon: "w-3.5 h-3.5" },
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={handleKeyDown}
        className={`w-full font-medium text-ink bg-silver/50 rounded outline-none focus:ring-1 focus:ring-plum ${sizes[size].input} ${inputClassName}`}
      />
    );
  }

  return (
    <div
      className={`flex items-center gap-1.5 cursor-pointer group/edit ${className}`}
      onClick={handleClick}
      title="Click to edit"
    >
      <span className={`font-medium text-ink truncate ${sizes[size].text}`}>
        {value}
      </span>
      {showPencil && (
        <PencilIcon
          className={`text-slate opacity-0 group-hover/edit:opacity-100 transition-opacity shrink-0 ${sizes[size].icon}`}
        />
      )}
    </div>
  );
}
