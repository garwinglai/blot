"use client";

import { CanvasStudio } from "@/components/features/canvas";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Sidebar panel wrapper for the Canvas studio. Two distinct modes share this one
 * panel:
 *
 *  - Workspace (default): the user's own canvas, seeded via panelData.imageUrl /
 *    assetId (e.g. "Edit in Canvas" from Assets, or picking a first image). Its
 *    last image is remembered so the sidebar reopens it.
 *  - Creative edit: a chat creative opened via openCreativeEdit — an ISOLATED
 *    session keyed to that creative, with a chatEdit pointer so the result can be
 *    committed back onto the card. It never overwrites the workspace, so the user
 *    can return to their workspace from the sidebar.
 *
 * The canvas panel stays mounted once opened (persistent). Keying CanvasStudio on
 * the active seed identity remounts it when the source changes — including the
 * switch between workspace and a creative edit — so each takes cleanly while
 * sessions persist per source image.
 */
export default function CanvasPanel({ panelData }) {
  const { canvasEdit } = useWorkspace();
  const editing = !!canvasEdit;
  const data = editing ? canvasEdit : panelData;

  const seedKey = editing
    ? `edit:${canvasEdit?.chatEdit?.entryId || canvasEdit?.imageUrl || "creative"}`
    : panelData?.assetId || panelData?.imageUrl || "blank";

  return (
    <CanvasStudio
      key={seedKey}
      seedImageUrl={data?.imageUrl}
      seedAssetId={data?.assetId}
      chatEdit={editing ? canvasEdit?.chatEdit || null : null}
    />
  );
}
