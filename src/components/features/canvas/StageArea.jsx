"use client";

import { useEffect, useState } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import EditStage from "./EditStage";
import CropControls from "./CropControls";
import GeneratingOverlay from "./GeneratingOverlay";
import ZoomControls, { DEFAULT_ZOOM } from "./ZoomControls";

function Center({ children }) {
  return <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-slate">{children}</div>;
}

// While brushing: what to do, then what happens next. Clear sits with it so a
// bad stroke is one click away from gone.
function BrushHint({ hasMark, onClear }) {
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-coal/85 text-cream text-[12px] pl-3.5 pr-1.5 py-1 shadow-sm whitespace-nowrap">
      {hasMark ? "Now say what to change" : "Paint over the part you want to change"}
      {hasMark && (
        <button type="button" onClick={onClear} className="rounded-full px-2 py-0.5 text-cream/80 hover:text-cream hover:bg-cream/15">
          Clear
        </button>
      )}
    </div>
  );
}

/** The picture and everything that floats over it. */
export default function StageArea({ s, restoring, onPickImage, stageRef, exportRef }) {
  // Zoom multiplies the fit-scale. A new picture or a new crop starts at the default.
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  useEffect(() => setZoom(DEFAULT_ZOOM), [s.image?.id, s.crop]);

  return (
    <div className="flex-1 min-w-0 min-h-0 relative bg-slate/8">
      {s.mode === "crop" && (
        <div className="absolute left-3 top-1/2 -translate-y-1/2 z-20"><CropControls onPick={s.setCropAspect} /></div>
      )}
      {s.mode === "brush" && !s.busy && <BrushHint hasMark={s.strokes.length > 0} onClear={s.clearStrokes} />}

      {s.image ? (
        <EditStage
          image={s.image}
          mode={s.mode}
          cropRect={s.cropRect}
          crop={s.crop}
          onCropChange={s.setCropRect}
          layers={s.layers}
          strokes={s.strokes}
          onStroke={s.addStroke}
          busy={!!s.busy}
          zoom={zoom}
          stageRef={stageRef}
          exportRef={exportRef}
        />
      ) : restoring ? (
        <Center>
          <div className="w-8 h-8 rounded-full border-2 border-slate/20 border-t-plum animate-spin" />
          <span className="text-sm font-medium">Loading your image…</span>
        </Center>
      ) : (
        <Center>
          <PhotoIcon className="w-7 h-7" />
          <button type="button" onClick={onPickImage} className="text-sm font-medium px-3 py-1.5 rounded-md bg-plum text-on-plum hover:bg-plum/90">
            Choose an image
          </button>
        </Center>
      )}
      {s.image && <ZoomControls zoom={zoom} onChange={setZoom} disabled={!!s.busy} />}
      {s.busy === "editing" && <GeneratingOverlay />}
    </div>
  );
}
