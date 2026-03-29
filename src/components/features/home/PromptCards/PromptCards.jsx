"use client";

import { useState } from "react";
import { motion } from "motion/react";

export default function PromptCards({ cards, onAutoSubmit }) {
  const [submitting, setSubmitting] = useState(false);

  const handleClick = async (prompt) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onAutoSubmit(prompt, {}, null, null, null, []);
    } finally {
      setSubmitting(false);
    }
  };

  // First 2 cards full-width, rest in 2-col grid
  const primary = cards.slice(0, 2);
  const secondary = cards.slice(2);

  return (
    <div className="flex flex-col gap-3">
      {primary.map((card, i) => (
        <CardButton key={card.id} card={card} onClick={handleClick} disabled={submitting} delay={i * 0.05} />
      ))}
      {secondary.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {secondary.map((card, i) => (
            <CardButton key={card.id} card={card} onClick={handleClick} disabled={submitting} delay={(primary.length + i) * 0.05} />
          ))}
        </div>
      )}
    </div>
  );
}

function CardButton({ card, onClick, disabled, delay }) {
  const Icon = card.icon;
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      onClick={() => onClick(card.prompt)}
      disabled={disabled}
      className="bg-paper/70 border border-slate/15 rounded-xl p-4 text-left min-h-[44px]
        hover:border-grape/40 hover:bg-grape/5 transition-all duration-200
        focus-visible:ring-2 focus-visible:ring-plum/50 focus-visible:outline-none
        disabled:opacity-50 disabled:pointer-events-none"
    >
      <div className="flex items-start gap-3">
        {Icon && <Icon className="w-5 h-5 text-plum shrink-0 mt-0.5" />}
        <div>
          <p className="text-sm font-medium text-ink">{card.title}</p>
          <p className="text-xs text-slate mt-1">{card.description}</p>
        </div>
      </div>
    </motion.button>
  );
}
