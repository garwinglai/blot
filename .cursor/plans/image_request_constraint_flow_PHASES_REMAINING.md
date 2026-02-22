# Image Request Constraint Flow — Remaining Phases

Phases 1 and 2 are complete. These phases are designed to run one at a time with UI tests after each.

---

## Phase 3: Only show approval card on latest message

**Goal:** ApprovalCard appears only for the last assistant message that has `pending_action`. Older cards are hidden once the user sends a new message.

### Tasks

1. **ChatHistory.jsx**
   - Compute `isLatestPendingMessage` for each message:
     - Last index in `messages` where `role === "assistant"` and `metadata?.pending_action` exists
     - For that message only, `isLatestPendingMessage === true`
   - Pass `isLatestPendingMessage` to each `ChatMessage`

2. **ChatMessage.jsx**
   - Accept prop `isLatestPendingMessage` (default `false`)
   - Render `ApprovalCard` only when `pendingAction && isLatestPendingMessage`

3. **Streaming edge case**
   - When `streamingContent` is shown, the streaming message is temporary and has no `pending_action`. When the stream completes, the real message (with `pending_action`) is added. Ensure the "latest" logic uses the final `messages` array. No extra logic needed if we only consider persisted messages.

### UI tests

1. **Single request:** Say "create an ad" → one ApprovalCard appears. ✓ (no change in behavior)
2. **Two requests in a row:** 
   - Say "create an ad" → card appears
   - Say "make another one" (without approving first) → second card appears; first card should disappear
3. **Approve then new message:** Approve the first card, then say "create another ad" → only the new card shows.

---

## Phase 4: Reject flow — persist draft and follow-up

**Goal:** Rejecting stores the schema as a draft and shows a short follow-up so the user can iterate or ask something else.

### Tasks

1. **Reject API or client flow**
   - Option A: New endpoint `POST /api/images/reject-request` that saves draft to `conversations.metadata.pending_image_request`
   - Option B: Client-side: on Reject, call an API to persist the draft, then optimistically hide the card

2. **Persist draft**
   - Write to `conversations.metadata.pending_image_request = { image_request, rejected_at }`
   - Supabase: `conversations.update({ metadata: { ...existing, pending_image_request } })`

3. **Follow-up message**
   - After Reject, append (or show) an assistant message: "How can I help? Change the wireframe, copy, or layout, or ask something else."
   - Option: Insert a system/assistant message via API, or show inline in the card after reject (simpler for Phase 4)

4. **ImageRequestApprovalCard**
   - On Reject: call persist API, then `onReject?.()` to hide. Optionally show a small inline "Draft saved" or "What would you like to change?"

### UI tests

1. **Reject persists draft:**
   - Say "create an ad" → card appears
   - Click Reject → card disappears
   - Refresh page or reload conversation → draft is in metadata (check DB or add a debug display)
2. **Resume from draft (Phase 5):** Defer to Phase 5 — user says "continue from my draft" or "change the layout" and we load the draft. For Phase 4, just verify draft is persisted.

---

## Phase 5: Iterative edits and resume from draft

**Goal:** User can request edits ("change wireframe to X", "make the headline shorter"). The AI calls `propose_image_request` again with the previous `image_request` as the base.

### Tasks

1. **System prompt (homeActionsPrompt.js)**
   - Add: "When the user requests changes to a proposed image request (e.g. change wireframe, edit copy, swap asset), call propose_image_request again. If there's a previous image request in the conversation (from an assistant message with pending_image_request or the last approved/rejected proposal), use it as the base and apply the requested changes. Pass the previous image_request as base_image_request in the tool if available."
   - Add: "When the user asks to create/edit an image and conversation has pending_image_request (from a prior reject), offer to continue from that draft."

2. **Tool: propose_image_request**
   - Extend input schema: `base_image_request` (object, optional)
   - When provided, pass to fillImageRequest

3. **fillImageRequest.js**
   - Accept `baseImageRequest` (optional)
   - When present, inject into LLM prompt: "Base ImageRequest to revise: {...}. User wants these changes: {user_request}. Produce an updated ImageRequest with the changes applied."

4. **Conversation context for base**
   - The chat AI needs access to the previous `image_request`. Options:
     - A: Pass it in the tool call — the AI reads the last assistant message content/metadata and includes it in the tool args. The tool schema would need `base_image_request` as optional.
     - B: In the stream handler or tool, inspect `history` for the last message with `metadata.pending_action` and extract `payload.image_request`. Pass that into the tool's execute. But the tool execute doesn't get history — it only gets args. So the AI must pass it.
   - Recommended: AI includes `base_image_request` in the tool call when the user is iterating. System prompt tells the AI to look at the last assistant message's displayed ImageRequest (or we could add it to the message content when we save the assistant message — e.g. append a hidden block `<!-- IMAGE_REQUEST: {...} -->` for context). Simpler: have the AI pass it. The AI sees the conversation; if the last assistant message had an ImageRequest, it can pass it. But the AI doesn't get structured metadata—it sees the message content. So we need the assistant message content to include a summary of the image request, OR we pass the base from the server. 
   - Cleaner approach: **Server-side base resolution.** In the stream handler, before calling the tool, we have `history`. When the tool is `propose_image_request`, we could intercept and inject the base. But we don't intercept—the tool runs with AI-provided args. So the AI must provide base_image_request. The AI can infer from the last assistant message. We could format the last assistant message to include "Previous image request: [JSON or summary]" so the AI can extract and pass it. For Phase 5, simplest: add to system prompt "The last assistant message may have proposed an ImageRequest. If the user asks to change it, include the previous image_request in your propose_image_request call." The AI would need to see it—we don't put JSON in the visible content. Alternatives: (1) Store last_image_request in conversation.metadata when we save the assistant message; the next tool call could read it—but the tool execute doesn't have access to conversation. (2) Pass conversation to buildBlotTools, and the tool execute could read conversation.metadata. That would work—we have access to supabase in the stream. So: when building tools, pass conversationId. The tool execute fetches the conversation, reads metadata.pending_image_request or we could store the last proposed image_request when we save the message. Let's store it when we save: in streamHandler, when we save the assistant message with pending_action for approve_image_request, also update conversation.metadata.last_proposed_image_request = payload.image_request. Then the tool execute can fetch the conversation and get last_proposed_image_request as the base. So:
   - streamHandler: when saving assistant message with pending_action action===approve_image_request, also update conversation.metadata.last_proposed_image_request
   - buildBlotTools: pass conversationId (we might already have it via closure—no, the tools are built in the route with conversationId). Actually the tools are built in streamHandler with... let me check. The tools are built in chatStreamWithTools which is called from streamHandler. The streamHandler has conversationId. The tools are buildBlotTools(aspectRatio, layoutId, brandKit, supabase, userId, emitSSE). We don't pass conversationId to buildBlotTools. We could add it. Then in propose_image_request execute, we could fetch the conversation and get metadata.last_proposed_image_request. But that would run on every propose_image_request. For the first one, there's no base. For the second one (edit), we'd have it. Good.
   - Simpler for Phase 5: just have the AI pass base_image_request when it detects an edit. The AI sees the conversation. The assistant message has content like "I've prepared your image request. Review the details below and approve or reject." The ImageRequest is in the ApprovalCard, which is in the DOM—the AI doesn't see that. The AI only sees message content. So we need to put the image_request somewhere the AI can see it. Option: Append to the assistant message content a markdown block with the JSON or a summary. When we save the assistant message in streamHandler, we have fullContent from the stream. We could append something like "\n\n<!-- IMAGE_REQUEST_JSON\n" + JSON.stringify(image_request) + "\n-->". That would be in the stored content. The AI in the next turn would see it. So when we persist the message, we inject the image request into the content for AI context. Let me simplify for the phase doc:
   - **Approach**: When saving an assistant message with `pending_action.action === "approve_image_request"`, append to `content` a hidden block: `\n\n[Previous image request for edits: ${JSON.stringify(payload.image_request)}]` or use a format the AI can parse. Actually we don't want to pollute the displayed content. We could use a metadata field that gets passed to the AI in the next turn—but the chat history is `{ role, content }`. We don't pass metadata to the model. So the only way for the AI to see the base is to have it in `content`. We could append it in a way that's not shown in the UI—e.g. put it in a HTML comment or a collapsible. ReactMarkdown might render it. Let me check—HTML comments in markdown are often stripped. We could append `\n\n<!-- BASE_IMAGE_REQUEST\n${JSON.stringify(...)}\n-->`. The model would see it in the context. The UI shows the message via ReactMarkdown—comments might not render. Let's go with that.
   - So: In streamHandler, when we have pendingAction for approve_image_request, we append to fullContent: `\n\n<!-- BASE_IMAGE_REQUEST\n${JSON.stringify(pendingAction.payload.image_request)}\n-->`. The next turn, the AI gets this in the history and can extract/pass it.
   - OR: Store in conversation.metadata.last_proposed_image_request. The next time the user sends a message, we load the conversation. The system prompt could include: "If the user is requesting changes to a previous image proposal, the base image request is in conversation metadata." But the system prompt is built once per request—we could inject it. In streamHandler we have the conversation. We could add to systemPromptOverride: `\n\nConversation metadata: ${JSON.stringify(conversation.metadata)}` when it has last_proposed_image_request. That would let the AI see it. A bit crude but works.
   - Cleaner: Store in conversation.metadata. In the route, when we build the system prompt for the home chat, we could append the draft/base if present. Or we could add a distinct "context" block that we pass to the model. The home chat uses buildHomeActionsPrompt. We don't have a hook for "conversation metadata" in the prompt. We'd need to extend the stream flow to optionally add that.
   - Simplest for Phase 5: **conversation.metadata + system prompt injection**. When we have conversation.metadata.pending_image_request or last_proposed_image_request, we inject into the system prompt (or as a user message prefix): "The user has a previous image request. When they ask to change it, use this as base: {json}". We need to do this in the stream. The stream gets `conversation` in runStreamController. We could modify the `message` passed to chatStreamWithTools: if conversation.metadata?.last_proposed_image_request and the user message suggests an edit (or we always include it when present), prepend to the message: "[Context: Previous image request available for edits: " + abbreviated + "]" or we add a separate "context" message. The Vercel SDK supports system and messages. We could add a system message that says "Previous image request: {...}". Let me just document: "Inject last_proposed_image_request into conversation context (e.g. append to system prompt or first user message) when present."
   - I'll keep the phase doc simpler and note that we need a mechanism to pass the base. The implementation can decide the cleanest approach.

5. **Stream handler**
   - When saving assistant message with `pending_action.action === "approve_image_request"`, update `conversations.metadata.last_proposed_image_request = payload.image_request`

6. **Pass base to tool**
   - buildBlotTools needs conversation or a way to get last_proposed_image_request. The tool runs in the Node process during the stream. We have supabase, userId, conversationId in the route. We could pass conversationId to buildBlotTools. In the tool execute, we do a quick supabase.from("conversations").select("metadata").eq("id", conversationId).single() and get last_proposed_image_request. Then we pass it to fillImageRequest as baseImageRequest. But wait—the tool execute runs when the AI calls the tool. At that moment we're in the same request/stream. We don't have conversationId in buildBlotTools. Let me check the route again... runStreamController has conversationId. It calls chatStreamWithTools({...}). The tools are buildBlotTools(aspectRatio, layoutId, brandKit, supabase, userId, emitSSE). So we have access to conversationId in the controller. We could pass it: buildBlotTools(..., conversationId). Then the tool execute can do await supabase.from("conversations").select("metadata").eq("id", conversationId).eq("user_id", userId).single() and get metadata.last_proposed_image_request. Good.

### UI tests

1. **Edit wireframe:**
   - Say "create an ad"
   - When card appears, say "change the layout to bottom text top image" (or "use sq_bottomText_topImage")
   - New card appears with updated layout; previous card is hidden (Phase 3)
2. **Resume from draft:**
   - Say "create an ad" → Reject (Phase 4)
   - Say "continue" or "change the headline to Summer Sale"
   - New card appears; if we injected the base, the copy/layout should be preserved with the requested change

---

## Phase 6: describeImageForEdits (vision for attached images)

**Goal:** When the user attaches images for edits, analyze them with a vision model so the AI can write precise edit prompts (e.g. "change the headline text to red, keep the product photo unchanged").

### Tasks

1. **Create describeImageForEdits.js**
   - `src/lib/ads/constraint/describeImageForEdits.js`
   - Input: `imageUrls: string[]`
   - Uses `generateTextWithFallback("vision", ...)` with a prompt like: "Describe this image for ad edit context: text content and placement, graphics/logos/icons, layout, colors, and elements to preserve or change. Be specific."
   - Returns a string (or structured object) describing the image(s)

2. **Integrate into propose_image_request**
   - When `image_urls.length > 0`, call `describeImageForEdits(image_urls)` before `fillImageRequest`
   - Pass the description into fillImageRequest (new param `imageDescription`)

3. **fillImageRequest.js**
   - Accept `imageDescription` (optional)
   - When present, add to LLM prompt: "User attached image(s). Image analysis: {imageDescription}. Use this to write a precise, element-specific prompt for the edit."

### UI tests

1. **Edit with image:**
   - Attach an ad image (with headline, product, etc.)
   - Say "change the headline to red"
   - The prompt in the approval card should reference specific elements (e.g. "change the headline text to red, keep the product image and layout unchanged") rather than generic "change text to red"

---

## Phase 7: Multi-image role assignment (optional polish)

**Goal:** When the user attaches multiple images, the AI assigns roles (hero, logo, product, background) based on layout slots and image content.

### Tasks

1. **fillImageRequest / describeImageForEdits**
   - For multiple images, the vision step describes each
   - LLM assigns role and slot_id per image based on layout slots
   - First image for edits: is_reference=true; others get hero, logo, product, etc.

2. **Schema**
   - Already supports role, slot_id, is_reference

### UI tests

1. Attach 2 images (e.g. product + logo)
2. Say "create an ad using these"
3. Each asset in the approval card has a meaningful role (e.g. product, logo)

---

## Execution order

| Phase | Focus                          | Dependency      |
|-------|---------------------------------|-----------------|
| **3** | isLatestPendingMessage          | None            |
| **4** | Reject → persist draft         | None            |
| **5** | Iterative edits, resume draft   | Phase 4 (draft) |
| **6** | describeImageForEdits          | None            |
| **7** | Multi-image roles              | Phase 6 (vision) |

Recommended order: **3 → 4 → 5 → 6 → 7**
