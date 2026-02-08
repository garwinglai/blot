"use client";

import { useState, useCallback } from "react";

const EXECUTE_URL = "/api/ads/meta/actions/execute";

/**
 * Execute an approved Blot campaign action (create/duplicate/update/push).
 * Call execute() with pending_action from message.metadata or { action, payload }.
 * @returns {{ execute, isExecuting, error, data }}
 */
export function useExecuteBlotAction() {
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  const execute = useCallback(async (pendingAction) => {
    if (!pendingAction?.action || typeof pendingAction.payload !== "object") {
      setError("Invalid action or payload");
      return null;
    }

    setIsExecuting(true);
    setError(null);
    setData(null);

    try {
      const res = await fetch(EXECUTE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: pendingAction.action,
          payload: pendingAction.payload,
        }),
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
  }, []);

  return { execute, isExecuting, error, data };
}
