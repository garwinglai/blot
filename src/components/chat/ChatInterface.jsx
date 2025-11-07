"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  ChatBubbleLeftRightIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import MessageBubble from "./MessageBubble";
import LoadingBubble from "./LoadingBubble";
import ChatInput from "./ChatInput";

export default function ChatInterface({
  campaignId,
  onToggleCollapse = null,
  isCollapsed = false,
}) {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingMessages, setIsFetchingMessages] = useState(true);
  const messagesEndRef = useRef(null);
  const supabase = createClient();
  const hasRetriedRef = useRef(false); // Prevent double retry in React Strict Mode

  // Fetch messages when campaignId changes
  useEffect(() => {
    if (!campaignId) {
      setIsFetchingMessages(false);
      return;
    }

    // Reset retry flag when campaign changes
    hasRetriedRef.current = false;

    const fetchMessages = async () => {
      setIsFetchingMessages(true);

      try {
        // Fetch messages from Supabase
        const { data: messagesData, error: messagesError } = await supabase
          .from("messages")
          .select("*")
          .eq("campaign_id", campaignId)
          .order("created_at", { ascending: true });

        if (messagesError) {
          console.error("Error fetching messages:", messagesError);
          setIsFetchingMessages(false);
          return;
        }

        if (messagesData) {
          // Transform messages to match the component's format
          // Messages from database should NOT have typewriter effect
          const formattedMessages = messagesData.map((msg) => ({
            id: msg.id,
            type: msg.role, // 'user' or 'assistant'
            content: msg.content,
            timestamp: new Date(msg.created_at).toLocaleTimeString(),
            shouldTypewrite: false, // No typewriter for messages loaded from DB
            showApprovalButtons: msg.metadata?.showApprovalButtons || false,
            postPreview: msg.metadata?.postPreview || null,
          }));
          setMessages(formattedMessages);

          // Check if last message is from user and retry sending to AI
          // Use ref to prevent double execution in React Strict Mode
          if (formattedMessages.length > 0 && !hasRetriedRef.current) {
            const lastMessage = formattedMessages[formattedMessages.length - 1];
            if (lastMessage.type === "user") {
              console.log("Last message is from user, retrying AI response...");
              hasRetriedRef.current = true; // Mark as retried to prevent duplicate calls
              // Automatically retry getting AI response
              handleSendMessage(lastMessage.content, true);
            }
          }
        }
      } catch (error) {
        console.error("Unexpected error fetching messages:", error);
      } finally {
        setIsFetchingMessages(false);
      }
    };

    fetchMessages();
  }, [campaignId, supabase]);

  useEffect(() => {
    if (!campaignId) {
      setIsFetchingMessages(false);
      return;
    }

    // Set up real-time subscription for new messages
    const channel = supabase
      .channel(`messages-${campaignId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          const newMessage = payload.new;

          // Only add assistant messages from real-time subscription
          // User messages are handled optimistically in the UI
          if (newMessage.role === "assistant") {
            const formattedMessage = {
              id: newMessage.id,
              type: newMessage.role,
              content: newMessage.content,
              timestamp: new Date(newMessage.created_at).toLocaleTimeString(),
              shouldTypewrite: true, // Always typewrite for NEW assistant messages
              showApprovalButtons: newMessage.metadata?.showApprovalButtons || false,
              postPreview: newMessage.metadata?.postPreview || null,
            };
            setMessages((prev) => [...prev, formattedMessage]);
          }
        }
      )
      .subscribe();

    // Cleanup subscription on unmount or campaignId change
    return () => {
      supabase.removeChannel(channel);
    };
  }, [campaignId, supabase]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleButtonAction = async (action) => {
    if (!campaignId) return;
    
    // Map button actions to message text
    const actionMessages = {
      approve: 'yes',
      modify: 'modify',
      cancel: 'cancel'
    };
    
    const message = actionMessages[action];
    if (!message) return;

    // Don't show user message in UI for button clicks
    // Just send directly to backend
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          campaignId,
          isRetry: false,
          isButtonAction: true, // Flag to indicate this is a button action
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to get response");
      }

      // The real-time subscription will handle adding the AI response
    } catch (error) {
      console.error("Error:", error);

      const errorMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: false,
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = async (message, isRetry = false) => {
    if (!message.trim() || !campaignId) return;

    // Only add user message optimistically if this is NOT a retry
    // (retry means the message already exists in the database)
    if (!isRetry) {
      const userMessage = {
        id: `temp-${Date.now()}`,
        type: "user",
        content: message,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: false,
      };
      setMessages((prev) => [...prev, userMessage]);
    }

    setInputMessage("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          campaignId, // Pass campaignId to API
          isRetry,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to get response");
      }

      // The API saves both user and assistant messages to Supabase
      // The real-time subscription will add assistant messages with typewriter effect
      // User messages stay as-is (they're already in the UI)
    } catch (error) {
      console.error("Error:", error);

      // Remove temp user message on error
      if (!isRetry) {
        setMessages((prev) =>
          prev.filter((msg) => !msg.id.startsWith("temp-"))
        );
      }

      const errorMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: false,
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  // Collapsed sidebar view
  if (isCollapsed) {
    return (
      <div className="h-full flex flex-col items-center justify-center">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-primary/10 rounded-2xl transition-all duration-200 group"
          title="Expand chat"
        >
          <ChatBubbleLeftRightIcon className="w-6 h-6 text-neutral-dark group-hover:text-primary" />
        </button>
        <div className="mt-2 text-xs text-neutral-dark transform -rotate-90 whitespace-nowrap">
          Chat
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col px-6 py-8">
      {/* Collapse button - only show when there are messages */}
      {messages.length > 0 && onToggleCollapse && (
        <div className="mb-4 flex justify-end">
          <button
            onClick={onToggleCollapse}
            className="p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300"
            title="Collapse chat"
          >
            <ChevronRightIcon className="w-3.5 h-3.5 text-neutral-dark/60" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-1 relative">
        {/* Fade effect at top when there are messages */}
        {messages.length > 0 && (
          <div className="sticky top-0 left-0 right-0 h-16 bg-gradient-to-b from-bg-light via-bg-light/80 to-transparent pointer-events-none z-10" />
        )}
        {isFetchingMessages ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center">
              <svg
                className="animate-spin h-8 w-8 text-primary mx-auto mb-2"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                ></circle>
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              <p className="text-xs text-neutral-dark">Loading messages...</p>
            </div>
          </div>
        ) : messages.length === 0 && !isLoading ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center">
              <h1 className="text-2xl font-medium text-bg-dark mb-2">
                Ask Lumi
              </h1>
              <p className="text-sm text-neutral-dark/60">AI Assistant</p>
              {onToggleCollapse && (
                <button
                  onClick={onToggleCollapse}
                  className="mt-8 p-2 hover:bg-bg-dark/5 rounded-full transition-all duration-300 inline-flex items-center justify-center"
                  title="Collapse chat"
                >
                  <ChevronRightIcon className="w-4 h-4 text-neutral-dark/60" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message, index) => {
              // Find the index of the last assistant message
              const lastAssistantIndex = messages
                .map((m) => m.type)
                .lastIndexOf("assistant");
              const isLastAssistant =
                message.type === "assistant" && index === lastAssistantIndex;

              return (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isLatest={isLastAssistant}
                  isWaitingForNewResponse={isLoading}
                  onButtonAction={handleButtonAction}
                />
              );
            })}
            {/* Only show LoadingBubble if we're loading AND don't have a response yet */}
            {isLoading &&
              (messages.length === 0 ||
                messages[messages.length - 1].type !== "assistant") && (
                <LoadingBubble />
              )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input */}
      <ChatInput
        inputMessage={inputMessage}
        setInputMessage={setInputMessage}
        isLoading={isLoading}
        onSendMessage={handleSendMessage}
      />
    </div>
  );
}
