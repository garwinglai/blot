"use client";

import { useState, useEffect } from "react";
import {
  SparklesIcon,
  RocketLaunchIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PencilSquareIcon,
  UserGroupIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import { FIXED_CARD, ROTATING_POOLS } from "./promptsConfig";

const ICONS = {
  SparklesIcon,
  RocketLaunchIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  PencilSquareIcon,
  UserGroupIcon,
  PhotoIcon,
};

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export default function SuggestivePrompts({ onSelectPrompt, className = "" }) {
  const [cards, setCards] = useState(null);

  useEffect(() => {
    setCards([FIXED_CARD, ...ROTATING_POOLS.map(pickRandom)]);
  }, []);

  if (!cards) return null;

  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`}>
      {cards.map(({ text, icon }) => {
        const Icon = ICONS[icon];
        return (
          <button
            key={text}
            onClick={() => onSelectPrompt(text)}
            className="group flex items-start gap-2.5 px-3 py-2.5 text-left text-sm text-slate/70 hover:text-ink border border-slate/20 hover:border-slate/40 rounded-lg transition-all cursor-pointer"
          >
            <Icon className="w-4 h-4 mt-0.5 shrink-0 text-slate/40 group-hover:text-plum transition-colors" />
            <span>{text}</span>
          </button>
        );
      })}
    </div>
  );
}
