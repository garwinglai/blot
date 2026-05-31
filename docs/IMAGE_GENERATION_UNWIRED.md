# Image Generation — Unwired for Rebuild

**Date:** 2025-02-10
**Status (2026-05-30): REBUILT.** Image generation + editing now ships as the Image Studio
(chat-driven, behind `IMAGE_STUDIO_ENABLED`). See `BLOT-IMAGE-STUDIO-BUILD.md`. The legacy
artifacts below have been removed: the broken `AIEditPanel` + brush mask UI and the dead
`approve_image_prompt` / `IMAGE_APPROVAL_URL` path. This doc is kept for history.

---

**Original teardown note (2025-02-10):** Image generation has been unwired from the Home chat. The feature will be rebuilt separately.

## What Was Unwired

### 1. Tool: `smart_image_gen` (removed)
- **File:** `src/lib/ai/tools/blotCampaignTools.js`
- **Was:** V3 pipeline tool that ran `runImagePipeline` for background removal, product placement, logo on images, ad design, etc.
- **Now:** Tool removed from `buildBlotTools()`. The AI no longer has an image generation tool.

### 2. ChatInput UI (simplified)
- **File:** `src/components/features/chat/ChatInput/ChatInput.jsx`
- **Removed:**
  - Aspect ratio selector (1:1, 4:5, 9:16, 16:9)
  - Image upload: drag/drop, paste, photo button
  - `attachedImages` state and related logic
  - `imageUrls` passed to `onSubmit` (now always `[]`)
- **Kept:** @ mentions (assets, integrations) for copy/context; ModelSelector; text input.

### 3. Home system prompt
- **File:** `src/lib/ai/homeActionsPrompt.js`
- **Removed:** IMAGE GENERATION section and `smart_image_gen` instructions.
- **Added:** Redirect for image requests — tell user the feature is being rebuilt.

### 4. Chat tool-result handling
- **File:** `src/lib/ai/chat.js`
- **Removed:**
  - `needs_prompt_approval` → `approve_image_prompt` pendingAction
  - `image_url` display in stream
  - `smart_image_gen` from TOOL_THINKING_STEPS (tool is gone)
- **Kept:** `performance_report`, proposal tools, other tool handling.

### 5. ApprovalCard & useExecuteBlotAction
- **Files:** `src/components/features/chat/ApprovalCard/ApprovalCard.jsx`, `src/hooks/useExecuteBlotAction.js`
- **Status:** `approve_image_prompt` handling left in place; it will never be triggered now. Can remove in cleanup.

---

## What Still Works (Unchanged)

- **Campaign proposal tools:** propose_create_campaign, propose_duplicate_campaign, propose_update_campaign, propose_push_campaign
- **Performance analysis:** analyze_ad_performance
- **@ mentions:** Assets and integrations for copy/context
- **Streaming, thinking indicator, pipeline steps:** Generic; pipeline steps won't fire without smart_image_gen
- **Chat flow:** Send message, stream response, save messages, conversation management

---

## Backend Artifacts (Leave for Now; Remove in Cleanup)

| Path | Purpose |
|------|---------|
| `src/lib/ads/pipeline/v3/` | V3 image pipeline (runImagePipeline, intentClassifier, stepExecutor, etc.) |
| `src/app/api/images/generate-with-approval/route.js` | Human-in-loop prompt approval API |
| `src/lib/ads/pipeline/v3/refinePrompt.js` | Vague prompt detection |

---

## Rebuild Checklist

When rebuilding image generation:

1. Restore `smart_image_gen` in `blotCampaignTools.js` (or replace with a new tool).
2. Restore or redesign ChatInput image UI (aspect ratio, image upload).
3. Restore homeActionsPrompt IMAGE GENERATION section.
4. Restore chat.js handling for tool results (image_url, needs_prompt_approval).
5. Wire up any new pipeline/API.
6. Test: image gen request → tool call → result display.
