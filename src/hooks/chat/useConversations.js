"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import useSWRInfinite from "swr/infinite";

const fetcher = (url) => fetch(url).then((r) => r.json());

const PAGE_SIZE = 30;

/**
 * Hook for managing conversations list.
 *
 * Uses keyset (cursor) pagination over `updated_at`, newest-first — we never
 * pull the whole history at once. Page 0 fetches the newest PAGE_SIZE; each
 * subsequent page asks for rows strictly older than the previous page's
 * `nextCursor`. The library loads more on scroll via `loadMore`.
 *
 * @param {string|null} initialId - Conversation ID from URL params
 */
export function useConversations(initialId = null) {
  const router = useRouter();
  /**
   * ⚠️ THE URL ONLY. THIS MUST NOT READ sessionStorage, AND IT USED TO.
   *
   * A `useState` initialiser runs DURING RENDER, on the server as well as the
   * client, so a `typeof window !== "undefined"` branch here returns a different
   * value in each — which is the textbook hydration mismatch React names in its
   * own error text. It only bites on a FULL page load of a URL with no id while
   * the key happens to be set: the server renders the idle composer, the client
   * hydrates the active conversation, and React throws away the tree.
   *
   * That combination was rare until the welcome tutorial's dev reset began doing
   * `location.href = "/home"` with a live `blot:pendingConvId` behind it, which
   * is exactly it. Reported 2026-09-07 as "Hydration failed" on the chat panel.
   *
   * The recovery it was doing is not lost — the effect below already reads the
   * same key and does the same thing, one tick later, which is where a browser
   * API belongs. The cost is a single frame of the idle view on a soft remount,
   * cross-faded by AnimatePresence, and that frame is what correct hydration
   * looks like.
   */
  const [currentId, setCurrentId] = useState(initialId);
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
    // Router may remount with stale params before URL updates; recover from sessionStorage.
    //
    // ⚠️ ONLY WHEN THE ADDRESS BAR STILL NAMES THAT CONVERSATION, AND THAT CHECK
    // IS THE WHOLE DIFFERENCE BETWEEN THE REMOUNT THIS RECOVERS AND THE LOAD IT
    // USED TO HIJACK. navigateToConversation writes the key and `/home/<id>` in
    // the same breath, so a soft remount with stale params has the id in the URL
    // and nothing but `useParams` disagreeing — that one is worth recovering. A
    // FULL LOAD of a bare `/home` is the opposite case wearing the same clothes:
    // the URL agrees there is no conversation open, and the leftover key is only
    // what this tab happened to be reading before. sessionStorage outlives a
    // sign-out, and signing back in lands on exactly that URL — so the first
    // thing after a login was being dragged back into the last thread this tab
    // had seen, under a URL that said `/home`, with the chat column painting an
    // empty conversation while that stale id was fetched. Reported 2026-09-08 as
    // "logging in shows a blank screen with just the composer".
    //
    // The key is consumed either way: a stale one must not survive to do this
    // again on the next remount.
    if (typeof window !== "undefined") {
      try {
        const pending = sessionStorage.getItem("blot:pendingConvId");
        if (pending) {
          sessionStorage.removeItem("blot:pendingConvId");
          if (window.location.pathname === `/home/${pending}`) {
            navigatingToRef.current = pending;
            setCurrentId(pending);
            return;
          }
        }
      } catch (_) {}
    }
    setCurrentId(null);
  }, [initialId]);

  // getKey returns null once the previous page reports no nextCursor, which
  // tells SWR there are no more pages to load.
  const getKey = useCallback((pageIndex, previousPageData) => {
    if (previousPageData && !previousPageData.nextCursor) return null;
    if (pageIndex === 0) return `/api/conversations?limit=${PAGE_SIZE}`;
    return `/api/conversations?limit=${PAGE_SIZE}&before=${encodeURIComponent(previousPageData.nextCursor)}`;
  }, []);

  const { data, error, isLoading, size, setSize, mutate } = useSWRInfinite(
    getKey,
    fetcher,
    { revalidateOnFocus: false, revalidateFirstPage: false }
  );

  // Flatten pages; dedupe by id so any boundary overlap from revalidation (a
  // selected conversation's updated_at bumps it to the top) can't show a row
  // twice.
  const conversations = (() => {
    if (!data) return [];
    const seen = new Set();
    const out = [];
    for (const page of data) {
      for (const c of page?.conversations || []) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
      }
    }
    return out;
  })();

  const currentConversation = conversations.find((c) => c.id === currentId);

  const hasMore = data ? Boolean(data[data.length - 1]?.nextCursor) : false;
  // Loading the *next* page (vs the initial load that `isLoading` covers): SWR
  // leaves the not-yet-fetched page slot undefined while it's in flight.
  const isLoadingMore = size > 0 && Boolean(data) && typeof data[size - 1] === "undefined";

  const loadMore = useCallback(() => {
    if (hasMore && !isLoadingMore) setSize((s) => s + 1);
  }, [hasMore, isLoadingMore, setSize]);

  // Refresh the library when a chat turn completes. On a conversation's first
  // turn the server generates a title (concurrent with the stream) and writes
  // it to the DB — without this refetch the sidebar keeps showing the "New
  // conversation" fallback until the next manual reload. The title write is an
  // LLM call that can land a beat after the client sees the stream close, so we
  // mutate immediately and again shortly after to catch a slow write. SWR
  // dedupes the requests, so firing on every turn is cheap.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer = null;
    const onTurnComplete = () => {
      mutate();
      timer = setTimeout(() => mutate(), 1500);
    };
    window.addEventListener("blot:chat-turn-complete", onTurnComplete);
    return () => {
      window.removeEventListener("blot:chat-turn-complete", onTurnComplete);
      if (timer) clearTimeout(timer);
    };
  }, [mutate]);

  /**
   * @param {object} [opts]
   * @param {boolean} [opts.navigate=true]
   * @param {object}  [opts.body] extra fields for the create route — today only
   *   `{ tutorial: true }`, which asks the server to title the row "Welcome
   *   tutorial" and mark it. Sent as a body rather than PATCHed afterwards
   *   because the title has to be on the row before the first turn: the chat
   *   stream route only generates one when `conversation.title` is empty, so a
   *   second write racing the first message is how the tutorial thread ends up
   *   named after whatever the owner happened to type.
   */
  const createConversation = useCallback(async ({ navigate = true, body = null } = {}) => {
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });

      if (!response.ok) {
        throw new Error("Failed to create conversation");
      }

      const { conversation } = await response.json();
      if (navigate) {
        setCurrentId(conversation.id);
        router.push(`/home/${conversation.id}`);
      }
      // Optimistically prepend to the first page — don't refetch because the
      // server filters by !inner(id) and the new conversation has no messages.
      mutate(
        (pages) => {
          if (!pages || pages.length === 0) {
            return [{ conversations: [conversation], nextCursor: null }];
          }
          const [first, ...rest] = pages;
          return [
            { ...first, conversations: [conversation, ...(first?.conversations || [])] },
            ...rest,
          ];
        },
        { revalidate: false }
      );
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
        // Preserve workspace panel state (panel/cid/aid) so switching conversations
        // doesn't close an open panel or drop the canvas source.
        window.history.replaceState(null, "", `/home/${id}${window.location.search}`);
      } catch (_) {}
    }
  }, []);

  const selectConversation = useCallback((id) => {
    // Touch updated_at so this conversation sorts to the top of the library.
    fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).then(() => mutate()).catch(() => {});
    // Switch via history.replaceState (navigateToConversation), NOT router.push.
    // A router.push races with any panel that owns its slice of the URL through
    // replaceState (the Plan panel's cid/step/ad/adset writes, its tab-sync): the
    // push doesn't update window.location synchronously, the panel's replaceState
    // re-pins the OLD path, and the browser path freezes on the previous
    // conversation while the chat shows the new one. A refresh then loads the
    // wrong chat. replaceState writes path + current search atomically, so it
    // composes with the panel's writes and the URL always stays consistent.
    navigateToConversation(id);
  }, [mutate, navigateToConversation]);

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

        mutate(); // Refresh the loaded pages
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
        // Navigate away first if deleting current conversation
        if (currentId === id) {
          setCurrentId(null);
          router.push("/home");
        }

        // Optimistically remove from whichever page holds it
        mutate(
          (pages) =>
            pages?.map((p) => ({
              ...p,
              conversations: (p?.conversations || []).filter((c) => c.id !== id),
            })),
          { revalidate: false }
        );

        const response = await fetch(`/api/conversations/${id}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          throw new Error("Failed to delete conversation");
        }

        mutate(); // Revalidate with server
        return true;
      } catch (err) {
        console.error("Failed to delete conversation:", err);
        mutate(); // Revalidate to restore on error
        return false;
      }
    },
    [currentId, mutate, router]
  );

  const deleteAllConversations = useCallback(async () => {
    try {
      if (currentId) {
        setCurrentId(null);
        router.push("/home");
      }

      // Optimistically collapse to a single empty page
      mutate([{ conversations: [], nextCursor: null }], { revalidate: false });
      setSize(1);

      const response = await fetch("/api/conversations", { method: "DELETE" });
      if (!response.ok) throw new Error("Failed to delete all conversations");

      mutate(); // Revalidate with server
      return true;
    } catch (err) {
      console.error("Failed to delete all conversations:", err);
      mutate(); // Revalidate to restore on error
      return false;
    }
  }, [currentId, mutate, setSize, router]);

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
    // Keep the query string. The open panel lives there (?panel=…&cid=…), and a
    // new chat must not close it — only the /c/<id> path segment is dropped.
    const search = typeof window !== "undefined" ? window.location.search : "";
    window.history.replaceState(null, "", `/home${search}`);
  }, []);

  return {
    conversations,
    currentConversation,
    currentId,
    isLoading,
    isLoadingMore,
    hasMore,
    loadMore,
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
