"use client";

import { useState, useCallback } from "react";

const META_EXECUTE_URL = "/api/ads/meta/actions/execute";
const IMAGE_APPROVAL_URL = "/api/images/generate-with-approval";
const IMAGE_REQUEST_APPROVAL_URL = "/api/images/approve-request";
const CAMPAIGN_DRAFT_CONFIRM_URL = "/api/campaign-drafts/confirm";
const CREATIVE_BATCH_APPROVE_URL = "/api/creative-batch/approve";

/**
 * Execute an approved Blot action (campaign, draft, or image prompt).
 * Call execute() with pending_action from message.metadata or { action, payload }.
 * For approve_image_prompt, pass conversationId to augment the payload.
 * @param {string} [conversationId] - Required for approve_image_prompt
 * @returns {{ execute, isExecuting, error, data }}
 */
export function useExecuteBlotAction(conversationId = null) {
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const execute = useCallback(async (pendingAction) => {
    if (!pendingAction?.action || typeof pendingAction.payload !== "object") {
      setError("Invalid action or payload");
      return null;
    }

    const isImageApproval = pendingAction.action === "approve_image_prompt";
    const isImageRequest = pendingAction.action === "approve_image_request";
    const isCampaignDraft = pendingAction.action === "approve_campaign_draft";
    const isCreativeBatch = pendingAction.action === "approve_creative_batch";
    const url = isImageRequest
      ? IMAGE_REQUEST_APPROVAL_URL
      : isImageApproval
        ? IMAGE_APPROVAL_URL
        : isCampaignDraft
          ? CAMPAIGN_DRAFT_CONFIRM_URL
          : isCreativeBatch
            ? CREATIVE_BATCH_APPROVE_URL
            : META_EXECUTE_URL;
    const payload = { ...pendingAction.payload };
    if ((isImageApproval || isImageRequest) && conversationId) {
      payload.conversation_id = conversationId;
    }

    setIsExecuting(true);
    setError(null);
    setData(null);

    try {
      const body =
        isImageRequest
          ? { image_request: payload.image_request, conversation_id: payload.conversation_id }
          : isImageApproval
            ? payload
            : isCampaignDraft
              ? {
                  draft_id: payload.draft_id,
                  ...(payload.awareness_level && { awareness_level: payload.awareness_level }),
                }
              : isCreativeBatch
                ? { experiment_id: payload.experiment_id, creative_batch_summary: payload.creative_batch_summary }
                : { action: pendingAction.action, payload: pendingAction.payload };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "Action failed");
        return null;
      }

      setData(json);
      return json;
    } catch (err) {
      setError(err.message || "Request failed");
      return null;
    } finally {
      setIsExecuting(false);
    }
  }, [conversationId]);

  return { execute, isExecuting, error, data };
}
