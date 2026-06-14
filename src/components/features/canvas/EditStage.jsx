"use client";

import dynamic from "next/dynamic";

// Konva touches `window` on import, so the stage is client-only (ssr: false).
const EditStageKonva = dynamic(() => import("./EditStageKonva"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <span className="text-sm text-slate/60">Loading canvas…</span>
    </div>
  ),
});

export default function EditStage(props) {
  return <EditStageKonva {...props} />;
}
