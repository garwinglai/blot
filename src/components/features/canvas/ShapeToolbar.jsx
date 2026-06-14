"use client";

import { useState, useRef, useEffect } from "react";
import { ArrowsPointingOutIcon, ArrowsPointingInIcon, TrashIcon } from "@heroicons/react/24/outline";
import { IconButton, Flyout, FillIcon, BorderIcon, OpacityIcon, RoundnessIcon } from "./controlChrome";
import { ShapeFillField, ShapeBorderField, ShapeOpacityField, ShapeRoundnessField } from "./shapeControlFields";

// Corner roundness only applies to rectangles, so it's added per-shape below.
const FILL = { key: "fill", label: "Fill", Icon: FillIcon, Field: ShapeFillField };
const BORDER = { key: "border", label: "Border", Icon: BorderIcon, Field: ShapeBorderField };
const ROUNDNESS = { key: "roundness", label: "Corners", Icon: RoundnessIcon, Field: ShapeRoundnessField, inline: true };
const OPACITY = { key: "opacity", label: "Opacity", Icon: OpacityIcon, Field: ShapeOpacityField };

/**
 * Left-side shape style tool — mirrors TextToolbar. Default is an icon-only
 * column with tooltips; clicking an icon opens that one control in a flyout,
 * and the bottom toggle expands every control at once.
 */
export default function ShapeToolbar({ layer, onStyleChange, onOpacityChange, onDelete }) {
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

  const fieldProps = { style: layer?.style || {}, layer, onStyleChange, onOpacityChange };
  const isRect = layer?.shape !== "ellipse";
  const CONTROLS = isRect ? [FILL, BORDER, ROUNDNESS, OPACITY] : [FILL, BORDER, OPACITY];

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
                <div className="shrink-0 w-28">
                  <Field {...fieldProps} />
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
      <IconButton
        icon={expanded ? <ArrowsPointingInIcon className="w-4 h-4" /> : <ArrowsPointingOutIcon className="w-4 h-4" />}
        label={expanded ? "Collapse" : "Expand all"}
        onClick={() => {
          setExpanded((v) => !v);
          setActiveKey(null);
        }}
      />
      {onDelete && <IconButton icon={<TrashIcon className="w-4 h-4" />} label="Delete" onClick={onDelete} />}
    </div>
  );
}
