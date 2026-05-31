"use client";

import { useState, useCallback } from "react";

const META_EXECUTE_URL = "/api/ads/meta/actions/execute";
const IMAGE_REQUEST_APPROVAL_URL = "/api/images/approve-request";
const CREATIVE_BATCH_APPROVE_URL = "/api/creative-batch/approve";

/**
 * Execute an approved Blot action (campaign / image request / creative batch).
 * Call execute() with pending_action from message.metadata or { action, payload }.
 * For approve_image_request, pass conversationId to augment the payload.
 * @param {string} [conversationId]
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

    const isImageRequest = pendingAction.action === "approve_image_request";
    const isCreativeBatch = pendingAction.action === "approve_creative_batch";
    const url = isImageRequest
      ? IMAGE_REQUEST_APPROVAL_URL
      : isCreativeBatch
        ? CREATIVE_BATCH_APPROVE_URL
        : META_EXECUTE_URL;
    const payload = { ...pendingAction.payload };
    if (isImageRequest && conversationId) {
      payload.conversation_id = conversationId;
    }

    setIsExecuting(true);
    setError(null);
    setData(null);

    try {
      const body =
        isImageRequest
          ? { image_request: payload.image_request, conversation_id: payload.conversation_id }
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
