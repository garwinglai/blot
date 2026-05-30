"use client";

import { motion } from "motion/react";
import {
  QuestionMarkCircleIcon,
  ChartBarIcon,
  RocketLaunchIcon,
  PhotoIcon,
  ChatBubbleLeftRightIcon,
  GlobeAltIcon,
} from "@heroicons/react/24/outline";

const PROMPTS = [
  {
    id: "how-to-use",
    icon: QuestionMarkCircleIcon,
    label: "How do I use Blot?",
    prompt: "How do I use Blot?",
  },
  {
    id: "analyze-campaigns",
    icon: ChartBarIcon,
    label: "Analyze my meta campaign",
    prompt: "Analyze my meta campaign",
  },
  {
    id: "analyze-website",
    icon: GlobeAltIcon,
    label: "Analyze my website",
    prompt: "Analyze my website",
  },
  {
    id: "create-campaign",
    icon: RocketLaunchIcon,
    label: "Create a new campaign",
    prompt: "Create a new campaign with my product @",
  },
  {
    id: "create-variations",
    icon: PhotoIcon,
    label: "Create ad variations with my product",
    prompt: "Create ad variations with my product @",
    disabled: true,
    badge: "Coming soon",
  },
];

export default function WelcomePrompts({ onSelectPrompt }) {
  return (
    <div className="space-y-2.5">
      {PROMPTS.map((item, i) => (
        <motion.button
          key={item.id}
          type="button"
          disabled={item.disabled}
          aria-disabled={item.disabled || undefined}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.4 + i * 0.06 }}
          onClick={() => !item.disabled && onSelectPrompt?.(item.prompt)}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all duration-200
            focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none
            ${item.disabled
              ? "border border-slate/10 bg-slate/[0.02] cursor-not-allowed opacity-60"
              : item.primary
                ? "bg-coal text-cream hover:bg-coal/90"
                : "border border-slate/15 hover:border-grape/40 hover:bg-grape/5"
            }`}
        >
          <item.icon
            className={`w-4.5 h-4.5 shrink-0 ${
              item.disabled
                ? "text-slate/50"
                : item.primary
                  ? "text-cream/70"
                  : "text-plum"
            }`}
          />
          <span
            className={`text-[13px] font-medium ${
              item.disabled
                ? "text-slate/70"
                : item.primary
                  ? "text-cream"
                  : "text-ink"
            }`}
          >
            {item.label}
          </span>
          {item.badge && (
            <span className="ml-auto text-[10px] font-medium uppercase tracking-wide text-slate/60 px-1.5 py-0.5 rounded-md bg-slate/10">
              {item.badge}
            </span>
          )}
        </motion.button>
      ))}

      <motion.button
        type="button"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.4 + PROMPTS.length * 0.06 }}
        onClick={() => onSelectPrompt?.("")}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-[13px] font-medium text-slate hover:text-ink hover:bg-slate/5 transition-colors"
      >
        <ChatBubbleLeftRightIcon className="w-4.5 h-4.5" />
        Go to Chat
      </motion.button>
    </div>
  );
}
