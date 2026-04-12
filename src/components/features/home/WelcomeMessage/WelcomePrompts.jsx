"use client";

import { motion } from "motion/react";
import {
  QuestionMarkCircleIcon,
  ChartBarIcon,
  RocketLaunchIcon,
  PhotoIcon,
  ChatBubbleLeftRightIcon,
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
    label: "Analyze my existing campaigns",
    prompt: "Analyze my existing campaigns",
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
  },
];

export default function WelcomePrompts({ onSelectPrompt }) {
  return (
    <div className="space-y-2.5">
      {PROMPTS.map((item, i) => (
        <motion.button
          key={item.id}
          type="button"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.4 + i * 0.06 }}
          onClick={() => onSelectPrompt?.(item.prompt)}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all duration-200
            focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none
            ${item.primary
              ? "bg-ink text-paper hover:bg-ink/90"
              : "border border-slate/15 hover:border-grape/40 hover:bg-grape/5"
            }`}
        >
          <item.icon
            className={`w-4.5 h-4.5 shrink-0 ${
              item.primary ? "text-paper/70" : "text-plum"
            }`}
          />
          <span
            className={`text-[13px] font-medium ${
              item.primary ? "text-paper" : "text-ink"
            }`}
          >
            {item.label}
          </span>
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
