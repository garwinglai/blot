"use client";

import { useState, useCallback } from "react";

const META_EXECUTE_URL = "/api/ads/meta/actions/execute";
const IMAGE_APPROVAL_URL = "/api/images/generate-with-approval";

/**
 * Execute an approved Blot action (campaign or image prompt).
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
    const url = isImageApproval ? IMAGE_APPROVAL_URL : META_EXECUTE_URL;
    const payload = { ...pendingAction.payload };
    if (isImageApproval && conversationId) {
      payload.conversation_id = conversationId;
    }

    setIsExecuting(true);
    setError(null);
    setData(null);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isImageApproval ? payload : { action: pendingAction.action, payload: pendingAction.payload }
        ),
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
