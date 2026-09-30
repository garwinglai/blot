"use client";

import { useState } from "react";
import { Input } from "@/components/ui";

export default function WordsToAvoid({ words = [], onChange, action = null }) {
  const [input, setInput] = useState("");

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && input.trim()) {
      e.preventDefault();
      if (!words.includes(input.trim())) {
        onChange([...words, input.trim()]);
      }
      setInput("");
    }
  };

  const handleRemove = (word) => {
    onChange(words.filter((w) => w !== word));
  };

  return (
    <div>
      <div className="flex items-center gap-1 mb-3">
        <h4 className="text-xs uppercase tracking-wider text-slate">
          Words to Avoid
        </h4>
        {action}
      </div>
      <div className="flex flex-wrap gap-2 mb-2">
        {words.map((word) => (
          <span
            key={word}
            className="inline-flex items-center gap-1 px-3 py-1 bg-silver/30 text-ink text-sm rounded-md"
          >
            {word}
            <button
              type="button"
              onClick={() => handleRemove(word)}
              className="text-slate hover:text-apricot ml-1"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="w-1/2">
        <Input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type and press Enter to add"
        />
      </div>
    </div>
  );
}
