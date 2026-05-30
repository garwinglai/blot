"use client";

import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import { ArrowUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { ChatHistory } from "@/components/features/chat";
import { useChat } from "@/hooks";
import { useCampaignConversation } from "./useCampaignConversation";
import AssetsHint from "./AssetsHint";
import TypewriterPrompts, { useTypewriterStream } from "./TypewriterPrompts";

const MAX_TEXTAREA_HEIGHT_PX = 120;

export default function CampaignChat({ campaign, initialConversationId }) {
  const [message, setMessage] = useState("");
  const textareaRef = useRef(null);

  const { conversationId, createConversation, isLoading: isLoadingConv } = useCampaignConversation(campaign?.id, initialConversationId);
  const { messages, isLoading: isLoadingChat, streamingContent, thinkingStep, error, sendMessage, clearError } = useChat(conversationId);

  // Buffer streaming chunks into a smooth typewriter reveal
  const typewriterContent = useTypewriterStream(streamingContent);

  const hasMessages = conversationId && (messages.length > 0 || streamingContent || isLoadingChat);
  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const userHasScrolledUpRef = useRef(false);
  const SCROLL_THRESHOLD_PX = 80;

  // Always auto-scroll to bottom as the response streams, unless the user has scrolled up
  useEffect(() => {
    if (userHasScrolledUpRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    userHasScrolledUpRef.current = distanceFromBottom > SCROLL_THRESHOLD_PX;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    const content = message.trim();
    setMessage("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    let activeConversationId = conversationId;
    if (!activeConversationId) {
      const newConv = await createConversation();
      if (!newConv) return;
      activeConversationId = newConv.id;
    }
    userHasScrolledUpRef.current = false; // New message: resume auto-scroll for the reply
    await sendMessage(content, {}, activeConversationId);
  };

  const handleChange = (e) => {
    setMessage(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const isSending = isLoadingChat;
  const disabled = !message.trim() || isSending;

  const inputForm = (
    <form onSubmit={handleSubmit} className="w-full max-w-sm">
      <div className="relative">
        <GlowEffect colors={GLOW_COLORS} mode="rotate" blur="medium" duration={5} className="rounded-tl-xl rounded-tr-xl rounded-br-xl" />
        <div className="relative bg-coal px-4 pt-3 pb-2 flex flex-col border border-slate/50 rounded-tl-xl rounded-tr-xl rounded-br-xl">
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0 relative">
              <textarea
                ref={textareaRef}
                value={message}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                placeholder=""
                rows={1}
                className="w-full bg-transparent text-sm leading-normal outline-none placeholder:text-slate/80 py-1.5 pl-2 pr-10 resize-none min-h-[2.25rem] overflow-y-auto text-[var(--color-paper)]"
                style={{ maxHeight: MAX_TEXTAREA_HEIGHT_PX }}
              />
              {message === "" && messages.length === 0 && (
                <div
                  className="absolute inset-0 flex items-start pointer-events-none pt-1.5 pl-2 pr-10"
                  aria-hidden
                >
                  <TypewriterPrompts />
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={disabled}
              className="flex items-center justify-center w-8 h-8 rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              aria-label="Send message"
            >
              <ArrowUpIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="flex justify-start mt-2">
            <AssetsHint />
          </div>
        </div>
      </div>
    </form>
  );

  return (
    <div
      className="sticky top-8 h-[calc(100vh-8rem)] flex flex-col rounded-xl overflow-hidden bg-paper"
      style={{
        background: "radial-gradient(ellipse 90% 80% at 50% 50%, color-mix(in srgb, var(--color-plum) 12%, var(--color-paper)) 0%, color-mix(in srgb, var(--color-grape) 10%, var(--color-paper)) 50%, var(--color-paper) 72%)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 72% 68% at 50% 50%, transparent 45%, var(--color-paper) 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.03] mix-blend-overlay"
        style={{ backgroundImage: "url(/textures/grain.svg)" }}
      />
      <div className="relative flex-1 flex flex-col min-h-0 p-6">
        {error && (
          <div className="mb-3 px-3 py-2 pr-8 text-xs text-apricot bg-apricot/10 rounded-lg relative">
            <p>{error}</p>
            <button
              type="button"
              onClick={clearError}
              className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors"
              aria-label="Dismiss error"
            >
              <XMarkIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {hasMessages ? (
          <>
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto min-h-0 -mx-2"
            >
              <ChatHistory
                messages={messages}
                isLoading={isLoadingChat}
                streamingContent={typewriterContent}
                thinkingStep={thinkingStep}
                variant="campaign"
              />
              <div ref={messagesEndRef} />
            </div>
            <div className="flex-shrink-0 pt-4 flex justify-center">
              {inputForm}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center flex-1 min-h-0">
            <div className="flex flex-col items-center gap-3 mb-6">
              <Image
                src="/blottie/chart.png"
                alt=""
                width={48}
                height={48}
                className="opacity-80"
                unoptimized
              />
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-widest text-slate/60 mb-1">
                  Ask Blot
                </p>
                <p className="text-sm font-light text-ink/90 truncate max-w-[240px]">
                  {campaign.name}
                </p>
              </div>
            </div>
            {inputForm}
          </div>
        )}
      </div>
    </div>
  );
}
