# Canvas: Live Layers + Unified Undo/Redo

Replace the destructive "Apply / Clear" overlay model with a live layer document.
Text and shapes stay editable until they're genuinely consumed (an AI edit or an
export). One undo/redo stack covers everything. No "Apply" button.

> **Status: IMPLEMENTED (2026-06-14).** All 5 phases shipped. Decisions locked:
> AI edit flattens the live composite then sends it; overlays are consumed on AI
> edit and translated (kept editable) on crop; the pre-edit composite is kept in
> the gallery so the user can jump back to "image + text, before AI". Build
> passes. Section below kept as the design record.

## Goals

1. **No Apply button.** Adding text/shapes just works — they live on the canvas
   and persist until consumed. No manual gate.
2. **Re-editable overlays.** Text stays text (move, recolor, retype) and shapes
   stay shapes until an AI edit or export flattens them.
3. **AI sees the live view.** An AI edit rasterizes the *current composite*
   (base + every text box and shape exactly as shown) and sends that bitmap.
   Confirmed behavior: flatten first, then send.
4. **One undo/redo.** A single command stack covers add/move/restyle/delete
   layer, crop, reshape, AI edit, and image switches.

## Current model (grounded in code)

- The active image (`image`) is a flat bitmap URL. Overlays (`layers`: text +
  shape) are transient Konva nodes on top — see `EditStageKonva.jsx`.
- `exportRef.current()` (set in `EditStageKonva.jsx:57-67`) returns a native-res
  PNG data URL of the **composite** (base + overlays) via `stage.toDataURL`.
- **Apply** (`applyOverlays` in `CanvasStudio.jsx:72-87`): deselect → wait 2 RAF
  → `exportRef.current()` → `addEdited(url)` appends a new flat bitmap to history.
  Destructive — text becomes pixels.
- **Clear** = `cancelTool` (drops all layers).
- AI edit (`applyEdit` → `runEdit`, `useCanvasStudio.js`) posts **`image.url`** —
  the flat base, *without* overlays. So today you must Apply before an AI edit for
  the AI to see your text.
- `history` is a flat list of bitmap versions. Undo/redo (just added) steps the
  active image's index through it — bitmap-level only.
- **Gap:** `CanvasActions` (`save`/`download`) uses `image.url`, so it also
  ignores unapplied overlays — Save silently drops pending text today.

## Target model

### Document
The editable state is a **doc**:

```
doc = {
  base:   { id, url, width, height, label, source, model, base /*lineage*/ },
  layers: [ /* ordered text/shape layers, fully editable */ ]
}
```

### Two distinct concepts (kept separate, on purpose)
- **Undo/redo stack** — linear history of `doc` snapshots. Every mutation pushes
  the new doc and clears the redo stack. This is what the undo/redo buttons drive.
- **Versions gallery** (the existing `HistoryStrip`) — the list of *bitmap
  results* produced this session: imports + AI edits + crops + reshapes. Used to
  compare AI outputs and jump back to a source. Layer ops do **not** add gallery
  entries. Clicking a thumbnail loads it as a new doc base (empty layers) and is
  itself one undoable mutation.

Rationale: undo = "step back through what I did"; gallery = "all the images I've
produced." Conflating them is what makes undo coarse today. Pro tools keep them
separate (Photoshop History vs Snapshots; Canva undo vs the elements list).

### When flatten happens (the only two times)
1. **AI edit** — rasterize the live composite (`exportRef`), send that bitmap to
   `/api/canvas/edit`. The AI returns a flat result → becomes the new doc base
   with **empty layers** (overlays consumed/baked, as confirmed).
2. **Export** (Save to Assets / Download) — rasterize the composite and save that.
   Does **not** clear layers (you're exporting, not editing).

Reshape produces a new base bitmap. **Crop is now non-destructive** (2026-06-14):
it's a `crop` rect stored on the doc — the stage renders the base clipped to it
and exports the clipped pixels, so the base bitmap (and the asset) is never
touched. Crop mode shows the full image with a frame; the clip applies on exit
(Enter / click Crop again), Esc cancels. Undo/redo reverses the rect. AI edits
and Save flatten the clipped composite, and the resulting base resets `crop` to
null. This keeps the base in Assets pristine and makes autosave cheap (store a
rect, not a data URL).

### What replaces Apply / Clear
- **Apply** → gone. Overlays persist as live doc state.
- **Clear** → `Delete`/`Backspace` removes the selected layer; undo reverts the
  last change. (Add `removeLayer(id)` + a delete affordance in the layer toolbar.)

## Key decisions

| Decision | Choice | Why |
|---|---|---|
| AI edit input | Flatten composite, then send | User sees == AI sees (confirmed) |
| Overlays after AI edit | Consumed (baked into new base) | AI returns flat pixels; predictable |
| Overlays after crop/reshape | Cleared | Image-px coords don't survive resize |
| Switch gallery image | New doc, empty layers, undoable | Layers belong to their image |
| Undo granularity | Per mutation (snapshot stack) | Simple, robust, in-memory cheap |
| Gallery vs undo | Separate | Different mental models |
| Export with overlays | Flatten composite, keep layers | Save shouldn't destroy your edits |

## Implementation

### `useCanvasStudio.js` — state model
Replace `image` + `history` + index-based undo with:

- `doc` (current), `past[]`, `future[]` (undo/redo snapshots of doc), `gallery[]`
  (bitmap versions for the strip).
- `commit(nextDoc)` — push current doc to `past`, set `doc = nextDoc`, clear
  `future`. The single funnel every mutation goes through.
- `undo()` / `redo()` — move between `past`/`future`. `canUndo`/`canRedo` derived.
- Layer ops (`addText`, `addShape`, `updateLayerStyle/Transform/Text/Opacity`,
  new `removeLayer`) become `commit({ ...doc, layers: next })`.
  - Note: live drag/restyle fires many events. **Coalesce** continuous gestures
    into one undo step — commit on gesture *end* (`onDragEnd`/`onTransformEnd`),
    and debounce text typing — so one drag isn't 60 undo entries.
- Base-producing ops (`addImage`, crop commit, reshape, AI result, gallery
  select) → `commit({ base: newBase, layers: [] })` and, when it's a new bitmap
  result, also append to `gallery`.
- AI edit: the hook can't reach the stage, so expose
  `applyEditWithImage(compositeUrl, prompt)` that posts the given bitmap; the
  component supplies the flattened composite (below).

### `CanvasStudio.jsx` — orchestration
- **AI edit handler** (new): if `doc.layers.length` → deselect, await 2 RAF,
  `url = exportRef.current()`; else `url = doc.base.url`. Then
  `s.applyEditWithImage(url, prompt)`. On export failure (tainted/CORS canvas,
  same `try/catch` as `applyOverlays`), surface "Couldn't include your text or
  shapes — try a different image source" and **don't** silently send the base.
- Wire `AIEditPanel.onApply` to this handler instead of `s.applyEdit`.
- Delete `applyOverlays` and remove the `hasOverlays` Apply/Clear buttons.
- `CanvasActions`: flatten composite before save/download when layers exist
  (pass an `onExport` that uses `exportRef`, with the same fallback).
- Add `Delete`/`Backspace` key handler → `s.removeLayer(selectedLayerId)`.

### `CanvasToolbar.jsx`
- Remove the `hasOverlays` Apply/Clear group.
- Undo/redo stay (now backed by the doc stack via the same props).

### `EditStageKonva.jsx`
- Minimal: it already takes `image` + `layers`. Feed it `doc.base` and
  `doc.layers`. Export mechanism unchanged.

### `HistoryStrip.jsx`
- Now driven by `gallery` (bitmap versions). Select = `commit` to that base.
  Remove (X) drops a gallery entry; if it's the current base, load the last
  remaining one.

## Edge cases
- **Tainted canvas / CORS**: `exportRef` throws if the base image was loaded
  without CORS. AI edit and export must catch and surface, not crash or silently
  drop overlays. (Fal URLs send CORS; `useImage(url, "anonymous")` already set.)
- **Export timing**: keep the deselect + 2× `requestAnimationFrame` wait so the
  transformer handles aren't baked into the flatten.
- **Busy**: undo/redo/edit disabled while `busy === "editing"`.
- **Empty layers**: AI edit sends `base.url` directly (no needless rasterize).
- **Memory**: snapshots hold a URL string + a small layer array — cheap. Cap the
  undo stack (e.g. 50) if needed.
- **Zoom**: export uses `pixelRatio = 1/scale`, so native-res flatten is
  zoom-independent (already handled).

## Phasing
1. **Doc + stacks** — refactor `useCanvasStudio` to `doc/past/future/gallery` +
   `commit`; port layer/base ops; wire undo/redo. Keep Apply working temporarily.
2. **Flatten-on-AI** — add `applyEditWithImage` + the component AI handler; AI now
   sees overlays.
3. **Drop Apply/Clear** — remove the buttons + `applyOverlays`; add
   `removeLayer` + Delete key + layer-toolbar delete.
4. **Export + gallery** — composite-aware Save/Download; `HistoryStrip` on
   `gallery`.
5. **Polish** — gesture coalescing for undo, stack cap, empty/error states.

## Files touched
- `useCanvasStudio.js` (core refactor)
- `CanvasStudio.jsx` (orchestration, AI flatten, remove Apply/Clear, delete key)
- `CanvasToolbar.jsx` (remove Apply/Clear group)
- `CanvasActions.jsx` (composite export)
- `HistoryStrip.jsx` (gallery)
- `EditStageKonva.jsx` (doc.base/doc.layers wiring — minimal)
- Layer toolbars (`TextToolbar.jsx` / `ShapeToolbar.jsx`): add a delete control

## Open questions
1. Gallery removal — undoable, or a separate non-undoable list action? (Leaning
   non-undoable; it's housekeeping, not editing.)
2. Undo stack cap — 50 enough for a session fine-tune tool?
3. After an AI edit, do we keep the *pre-edit* composite in the gallery so the
   user can revert to "my image with text before AI touched it"? (Leaning yes —
   add the flattened input to the gallery too.)
