"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing conversations list
 * @param {string|null} initialId - Conversation ID from URL params
 */
export function useConversations(initialId = null) {
  const router = useRouter();
  const [currentId, setCurrentId] = useState(initialId);

  // Sync with URL param when it changes
  useEffect(() => {
    setCurrentId(initialId);
  }, [initialId]);

  const { data, error, isLoading, mutate } = useSWR(
    "/api/conversations",
    fetcher,
    { revalidateOnFocus: false }
  );

  const conversations = data?.conversations || [];
  const currentConversation = conversations.find((c) => c.id === currentId);

  const createConversation = useCallback(async ({ navigate = true } = {}) => {
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error("Failed to create conversation");
      }

      const { conversation } = await response.json();
      if (navigate) {
        // Full navigation — set state and push route
        setCurrentId(conversation.id);
        router.push(`/home/${conversation.id}`);
      }
      // When navigate: false, caller controls when to set currentId
      // (prevents SWR from fetching empty conversation and overwriting optimistic messages)
      mutate(); // Refresh the list
      return conversation;
    } catch (err) {
      console.error("Failed to create conversation:", err);
      return null;
    }
  }, [mutate, router]);

  // Update state + URL silently without triggering Next.js navigation (no blink)
  const navigateToConversation = useCallback((id) => {
    setCurrentId(id);
    window.history.replaceState(null, "", `/home/${id}`);
  }, []);

  const selectConversation = useCallback((id) => {
    // Only navigate - the useEffect above will sync currentId from URL params
    // This prevents double state updates that cause double fetches
    router.push(`/home/${id}`);
  }, [router]);

  const updateConversationTitle = useCallback(
    async (id, title) => {
      try {
        const response = await fetch(`/api/conversations/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        });

        if (!response.ok) {
          throw new Error("Failed to update conversation");
        }

        mutate(); // Refresh the list
        return true;
      } catch (err) {
        console.error("Failed to update conversation:", err);
        return false;
      }
    },
    [mutate]
  );

  const deleteConversation = useCallback(
    async (id) => {
      try {
        const response = await fetch(`/api/conversations/${id}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          throw new Error("Failed to delete conversation");
        }

        // Navigate to /home if deleted conversation was current
        if (currentId === id) {
          setCurrentId(null);
          router.push("/home");
        }

        mutate(); // Refresh the list
        return true;
      } catch (err) {
        console.error("Failed to delete conversation:", err);
        return false;
      }
    },
    [currentId, mutate, router]
  );

  const clearCurrentConversation = useCallback(() => {
    // Only navigate - the useEffect above will sync currentId from URL params (null)
    // This prevents double state updates that cause double renders
    router.push("/home");
  }, [router]);

  // Reset without navigation (silent URL update, no blink)
  const resetConversation = useCallback(() => {
    setCurrentId(null);
    window.history.replaceState(null, "", "/home");
  }, []);

  return {
    conversations,
    currentConversation,
    currentId,
    isLoading,
    error,
    createConversation,
    navigateToConversation,
    selectConversation,
    updateConversationTitle,
    deleteConversation,
    clearCurrentConversation,
    resetConversation,
    refresh: mutate,
  };
}
