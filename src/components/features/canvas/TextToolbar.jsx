"use client";

import { useState, useRef, useEffect } from "react";
import { ArrowsPointingOutIcon, ArrowsPointingInIcon, TrashIcon } from "@heroicons/react/24/outline";
import {
  IconButton, Flyout,
  FontIcon, SizeIcon, FormatIcon, AlignIcon, ColorIcon, FillIcon, OpacityIcon, BorderIcon, RoundnessIcon,
} from "./controlChrome";
import {
  FontField, SizeField, FormatField, AlignField, ColorField, FillField, OpacityField, BorderField, RoundnessField,
} from "./textControlFields";

// `inline` controls put the title and control on one row to keep the box short.
const CONTROLS = [
  { key: "font", label: "Font", Icon: FontIcon, Field: FontField, inline: true },
  { key: "size", label: "Size", Icon: SizeIcon, Field: SizeField, inline: true },
  { key: "style", label: "Style", Icon: FormatIcon, Field: FormatField, inline: true },
  { key: "align", label: "Alignment", Icon: AlignIcon, Field: AlignField, inline: true },
  { key: "color", label: "Text color", Icon: ColorIcon, Field: ColorField, inline: true },
  { key: "fill", label: "Background", Icon: FillIcon, Field: FillField, inline: true },
  { key: "opacity", label: "Background opacity", Icon: OpacityIcon, Field: OpacityField },
  { key: "border", label: "Border", Icon: BorderIcon, Field: BorderField, inline: true },
  { key: "roundness", label: "Corners", Icon: RoundnessIcon, Field: RoundnessField, inline: true },
];

/**
 * Left-side text style tool. Default is an icon-only column with tooltips;
 * clicking an icon opens that one control in a flyout, and the bottom toggle
 * expands every control at once.
 */
export default function TextToolbar({ layer, onStyleChange, brandFonts = [], palette = [], onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const [activeKey, setActiveKey] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!activeKey) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setActiveKey(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [activeKey]);

  const fieldProps = { style: layer?.style || {}, onStyleChange, brandFonts, palette };

  return (
    <div ref={ref} className="flex flex-col gap-1 p-1.5 bg-paper/90 backdrop-blur-sm border border-slate/15 rounded-xl shadow-sm">
      {expanded ? (
        <div className="flex flex-col gap-2.5 w-56 px-1.5 py-1">
          {CONTROLS.map(({ key, label, Icon, Field, inline }) =>
            inline ? (
              <div key={key} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-slate/70 min-w-0">
                  <Icon />
                  <span className="text-[11px] font-medium truncate">{label}</span>
                </div>
                <div className={`shrink-0 ${["size", "font", "roundness"].includes(key) ? "w-[5.75rem]" : ""}`}>
                  <Field {...fieldProps} compact />
                </div>
              </div>
            ) : (
              <div key={key}>
                <div className="flex items-center gap-2 mb-1.5 text-slate/70">
                  <Icon />
                  <span className="text-[11px] font-medium">{label}</span>
                </div>
                <Field {...fieldProps} />
              </div>
            )
          )}
        </div>
      ) : (
        CONTROLS.map(({ key, label, Icon, Field }) => (
          <div key={key} className="relative">
            <IconButton
              icon={<Icon />}
              label={label}
              active={activeKey === key}
              onClick={() => setActiveKey((k) => (k === key ? null : key))}
            />
            {activeKey === key && (
              <Flyout label={label}>
                <Field {...fieldProps} />
              </Flyout>
            )}
          </div>
        ))
      )}

      <div className="h-px bg-slate/10 my-0.5" />
      {expanded ? (
        // Expanded: collapse on the left, delete on the right.
        <div className="flex items-center justify-between">
          <IconButton
            icon={<ArrowsPointingInIcon className="w-4 h-4" />}
            label="Collapse"
            onClick={() => { setExpanded(false); setActiveKey(null); }}
          />
          {onDelete && <IconButton icon={<TrashIcon className="w-4 h-4" />} label="Delete" onClick={onDelete} />}
        </div>
      ) : (
        // Collapsed: stacked icon column (delete above expand).
        <>
          {onDelete && <IconButton icon={<TrashIcon className="w-4 h-4" />} label="Delete" onClick={onDelete} />}
          <IconButton
            icon={<ArrowsPointingOutIcon className="w-4 h-4" />}
            label="Expand all"
            onClick={() => { setExpanded(true); setActiveKey(null); }}
          />
        </>
      )}
    </div>
  );
}
