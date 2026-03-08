"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  SparklesIcon,
  RocketLaunchIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PencilSquareIcon,
  UserGroupIcon,
  PhotoIcon,
  DocumentTextIcon,
  LightBulbIcon,
  CalendarIcon,
} from "@heroicons/react/24/outline";
import { AGENT_PROMPTS } from "./promptsConfig";
import { AGENTS, DEFAULT_AGENT } from "@/constants/agents";

// Slightly saturated tints that register on the light paper background
const AGENT_GLOW = {
  plum: "#c4a0e0",
  paper: "#d6cec4",
  apricot: "#f0a894",
};

const ICONS = {
  SparklesIcon,
  RocketLaunchIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PencilSquareIcon,
  UserGroupIcon,
  PhotoIcon,
  DocumentTextIcon,
  LightBulbIcon,
  CalendarIcon,
};

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const FADE_BOTH =
  "linear-gradient(to bottom, transparent, black 16px, black calc(100% - 16px), transparent)";
const FADE_BOTTOM =
  "linear-gradient(to bottom, black, black calc(100% - 16px), transparent)";

export default function SuggestivePrompts({
  onSelectPrompt,
  className = "",
  agentType = DEFAULT_AGENT,
}) {
  const [cards, setCards] = useState(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const config = AGENT_PROMPTS[agentType] || AGENT_PROMPTS[DEFAULT_AGENT];
    setCards([config.fixed, ...config.pools.map(pickRandom)]);
  }, [agentType]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setScrolledUp(el.scrollTop > 2);
  }, []);

  if (!cards) return null;

  const mask = scrolledUp ? FADE_BOTH : FADE_BOTTOM;
  const agentColor = AGENT_GLOW[AGENTS[agentType]?.color] || AGENT_GLOW.plum;

  return (
    <div className={`flex justify-end ${className}`}>
      <div className="relative">
        {/* Colored glow behind prompts */}
        <div
          className="absolute -inset-4 rounded-2xl blur-2xl pointer-events-none"
          style={{ background: agentColor, opacity: 0.18 }}
        />
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative overflow-y-auto scrollbar-none"
          style={{
            maxHeight: "5.5rem",
            maskImage: mask,
            WebkitMaskImage: mask,
          }}
        >
          <div className="flex flex-col items-end gap-1.5 py-1">
          {cards.map(({ text, icon }) => {
            const Icon = ICONS[icon];
            return (
              <button
                key={text}
                onClick={() => onSelectPrompt(text)}
                className="group flex items-center gap-2 text-right text-[13px] text-slate/40 hover:text-slate/70 transition-colors cursor-pointer shrink-0"
              >
                <span>{text}</span>
                {Icon && (
                  <Icon className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:opacity-80 transition-opacity" />
                )}
              </button>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
}
