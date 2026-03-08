"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing conversations list
 * @param {string|null} initialId - Conversation ID from URL params
 */
export function useConversations(initialId = null) {
  const router = useRouter();
  const [currentId, setCurrentId] = useState(() => {
    if (initialId) return initialId;
    if (typeof window !== "undefined") {
      try {
        const pending = sessionStorage.getItem("blot:pendingConvId");
        if (pending) return pending;
      } catch (_) {}
    }
    return initialId;
  });
  const navigatingToRef = useRef(null);

  // Sync with URL param when it changes.
  // During navigateToConversation, Next.js can briefly render with stale
  // params (initialId=null) before the URL updates. Overwriting currentId
  // would clear state and hide ChatHistory/ImageWorkspacePanel. We use a ref
  // to detect this transition and skip the overwrite.
  useEffect(() => {
    if (initialId) {
      navigatingToRef.current = null;
      setCurrentId(initialId);
      return;
    }
    if (navigatingToRef.current) {
      return;
    }
    // Router may remount with stale params before URL updates; recover from sessionStorage
    if (typeof window !== "undefined") {
      try {
        const pending = sessionStorage.getItem("blot:pendingConvId");
        if (pending) {
          sessionStorage.removeItem("blot:pendingConvId");
          navigatingToRef.current = pending;
          setCurrentId(pending);
          return;
        }
      } catch (_) {}
    }
    setCurrentId(null);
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

  // Use window.history.replaceState to update URL without triggering Next.js navigation.
  // router.replace can cause a soft nav that briefly remounts with stale params, clearing
  // currentId and hiding ChatHistory. history.replaceState updates the URL in-place.
  const navigateToConversation = useCallback((id) => {
    navigatingToRef.current = id;
    setCurrentId(id);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("blot:pendingConvId", id);
        const url = `/home/${id}`;
        window.history.replaceState(null, "", url);
      } catch (_) {}
    }
  }, []);

  const selectConversation = useCallback((id) => {
    // Touch updated_at so this conversation sorts to the top of the library
    fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).then(() => mutate()).catch(() => {});
    // Navigate - the useEffect above will sync currentId from URL params
    router.push(`/home/${id}`);
  }, [router, mutate]);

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

  const deleteAllConversations = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations", { method: "DELETE" });
      if (!response.ok) throw new Error("Failed to delete all conversations");

      if (currentId) {
        setCurrentId(null);
        router.push("/home");
      }

      mutate();
      return true;
    } catch (err) {
      console.error("Failed to delete all conversations:", err);
      return false;
    }
  }, [currentId, mutate, router]);

  const clearCurrentConversation = useCallback(() => {
    // Only navigate - the useEffect above will sync currentId from URL params (null)
    // This prevents double state updates that cause double renders
    router.push("/home");
  }, [router]);

  // Reset without navigation (silent URL update, no blink)
  const resetConversation = useCallback(() => {
    navigatingToRef.current = null;
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("blot:pendingConvId");
      } catch (_) {}
    }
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
    deleteAllConversations,
    clearCurrentConversation,
    resetConversation,
    refresh: mutate,
  };
}
