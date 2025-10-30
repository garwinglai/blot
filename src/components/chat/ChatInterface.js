"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import { ChatBubbleLeftRightIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import MessageBubble from "./MessageBubble";
import LoadingBubble from "./LoadingBubble";
import ChatInput from "./ChatInput";

export default function ChatInterface({ 
  campaignId,
  onToggleCollapse = null, 
  isCollapsed = false
}) {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingMessages, setIsFetchingMessages] = useState(true);
  const messagesEndRef = useRef(null);
  const supabase = createClient();

  // Fetch messages when campaignId changes
  useEffect(() => {
    if (!campaignId) {
      setIsFetchingMessages(false);
      return;
    }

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
          const formattedMessages = messagesData.map((msg) => ({
            id: msg.id,
            type: msg.role, // 'user' or 'assistant'
            content: msg.content,
            timestamp: new Date(msg.created_at).toLocaleTimeString(),
          }));
          setMessages(formattedMessages);
        }
      } catch (error) {
        console.error("Unexpected error fetching messages:", error);
      } finally {
        setIsFetchingMessages(false);
      }
    };

    fetchMessages();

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
          console.log("New message detected:", payload);
          const newMessage = payload.new;
          const formattedMessage = {
            id: newMessage.id,
            type: newMessage.role,
            content: newMessage.content,
            timestamp: new Date(newMessage.created_at).toLocaleTimeString(),
          };
          setMessages((prev) => [...prev, formattedMessage]);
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

  const handleSendMessage = async (message) => {
    if (!message.trim() || !campaignId) return;

    // Optimistically add user message to UI
    const tempUserMessage = {
      id: `temp-${Date.now()}`,
      type: "user",
      content: message,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, tempUserMessage]);
    setInputMessage("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          message,
          campaignId, // Pass campaignId to API
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to get response");
      }

      // The real-time subscription will handle adding the actual messages
      // from the database, so we remove the temporary message
      setMessages((prev) => prev.filter((msg) => msg.id !== tempUserMessage.id));

    } catch (error) {
      console.error("Error:", error);

      // Remove temp message and show error
      setMessages((prev) => prev.filter((msg) => msg.id !== tempUserMessage.id));

      const errorMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  // Collapsed sidebar view
  if (isCollapsed) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white">
        <button
          onClick={onToggleCollapse}
          className="p-3 hover:bg-gray-100 rounded-lg transition-colors group"
          title="Expand chat"
        >
          <ChatBubbleLeftRightIcon className="w-6 h-6 text-gray-500 group-hover:text-blue-600" />
        </button>
        <div className="mt-2 text-xs text-gray-400 transform -rotate-90 whitespace-nowrap">
          Chat
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="border-b border-gray-200 p-4 bg-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-lg font-semibold text-gray-900">Ask Lumi</h1>
            <p className="text-xs text-gray-500">AI Marketing Assistant</p>
          </div>
        </div>
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="p-1 hover:bg-gray-100 rounded-md transition-colors"
            title="Collapse chat"
          >
            <ChevronRightIcon className="w-4 h-4 text-gray-500" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3">
        {isFetchingMessages ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center">
              <svg
                className="animate-spin h-8 w-8 text-blue-600 mx-auto mb-2"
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
              <p className="text-xs text-gray-500">Loading messages...</p>
            </div>
          </div>
        ) : messages.length === 0 && !isLoading ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center max-w-md px-4">
              <div className="bg-gradient-to-br from-blue-100 to-purple-100 rounded-full mx-auto mb-4 flex items-center justify-center w-16 h-16">
                <ChatBubbleLeftRightIcon className="text-blue-600 w-8 h-8" />
              </div>
              <h3 className="font-semibold text-gray-900 mb-3 text-base">
                Hi! I&apos;m Lumi
              </h3>
              <p className="text-gray-600 mb-4 text-xs">
                Your AI marketing assistant. I can help you create and optimize ad campaigns.
              </p>
              <div className="space-y-2 text-left">
                <p className="text-gray-500 font-medium mb-2 text-xs">Try asking:</p>
                <button
                  onClick={() => setInputMessage("Create a Meta ad campaign for my business")}
                  className="w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 px-3 py-2 text-xs"
                >
                  Create a Meta ad campaign for my business
                </button>
                <button
                  onClick={() => setInputMessage("Help me analyze my brand")}
                  className="w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 px-3 py-2 text-xs"
                >
                  Help me analyze my brand
                </button>
                <button
                  onClick={() => setInputMessage("What can you do?")}
                  className="w-full text-left bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:bg-blue-50 transition-all text-gray-700 px-3 py-2 text-xs"
                >
                  What can you do?
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            {isLoading && <LoadingBubble />}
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
