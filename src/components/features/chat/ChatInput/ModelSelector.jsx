"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDownIcon, SparklesIcon, CheckIcon } from "@heroicons/react/24/outline";

/** Chat models — keys match modelRegistry.js on the server */
const CHAT_MODELS = [
  { id: "claude-sonnet",    name: "Claude Sonnet 4",   short: "Sonnet 4",   desc: "Creative quality" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash",  short: "Gemini",     desc: "Fast & cheap" },
  { id: "gpt-5.2",          name: "GPT-5.2",           short: "GPT-5.2",    desc: "All-around" },
];

/** Image generation models */
const IMAGE_MODELS = [
  { id: "recraft-v3",      name: "Recraft v3",    short: "Recraft",   desc: "Design & text" },
  { id: "flux-pro",        name: "Flux Pro",       short: "Flux",      desc: "Photorealistic" },
  { id: "nano-banana-pro", name: "Nano Banana",    short: "Banana",    desc: "Fast concepts" },
];

const DEFAULT_CHAT = CHAT_MODELS[0].id;
const DEFAULT_IMAGE = IMAGE_MODELS[0].id;

function ModelRow({ model, isSelected, onSelect }) {
  return (
    <button
      onClick={onSelect}
      className="flex items-center justify-between w-full px-3 py-1.5 text-left transition-colors hover:bg-slate/20"
    >
      <div className="flex items-center gap-2">
        {isSelected ? (
          <CheckIcon className="w-3 h-3 text-grape" />
        ) : (
          <span className="w-3" />
        )}
        <span className={`text-xs ${isSelected ? "text-paper font-medium" : "text-paper/70"}`}>
          {model.name}
        </span>
      </div>
      <span className="text-[10px] text-slate/50">{model.desc}</span>
    </button>
  );
}

export default function ModelSelector({
  autoMode,
  onAutoModeChange,
  selectedModel,
  onSelectModel,
  selectedImageModel,
  onSelectImageModel,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  // Button label
  const chatShort = CHAT_MODELS.find((m) => m.id === selectedModel)?.short;
  const imageShort = IMAGE_MODELS.find((m) => m.id === selectedImageModel)?.short;

  // Close only on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const handleAutoToggle = () => {
    const next = !autoMode;
    onAutoModeChange(next);
    if (next) {
      // Switching to auto — reset both
      onSelectModel("auto");
      onSelectImageModel("auto");
    } else {
      // Switching to manual — set sensible defaults
      onSelectModel(DEFAULT_CHAT);
      onSelectImageModel(DEFAULT_IMAGE);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors"
      >
        {autoMode ? (
          <span className="nav-glow-text text-xs font-medium">Auto</span>
        ) : (
          <span className="text-xs">
            <span className="text-paper/90">{chatShort || "Auto"}</span>
            <span className="text-slate/40 mx-1">·</span>
            <span className="text-paper/50">{imageShort || "Auto"}</span>
          </span>
        )}
        <ChevronDownIcon
          className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute bottom-full right-0 mb-2 bg-ink border border-slate/30 rounded-lg overflow-hidden z-50 min-w-[240px]"
          >
            {/* ── Auto toggle ── */}
            <div className="px-3 pt-3 pb-2">
              <button
                type="button"
                onClick={handleAutoToggle}
                className="flex items-center justify-between w-full"
              >
                <div className="flex items-center gap-2">
                  {autoMode ? (
                    <span className="nav-glow-text text-xs font-semibold">Auto</span>
                  ) : (
                    <>
                      <SparklesIcon className="w-3.5 h-3.5 text-slate/40" />
                      <span className="text-xs font-medium text-paper/70">Auto</span>
                    </>
                  )}
                </div>
                <div
                  role="switch"
                  aria-checked={autoMode}
                  className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-all duration-300 ${
                    autoMode ? "nav-glow-dot" : "bg-slate/30"
                  }`}
                >
                  <motion.span
                    className="pointer-events-none inline-block h-4 w-4 rounded-full bg-paper shadow-sm mt-0.5"
                    animate={{ x: autoMode ? 17 : 2 }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  />
                </div>
              </button>
              {autoMode && (
                <p className="mt-1.5 text-[10px] text-slate/50 leading-relaxed">
                  Blot picks the best model for each task.
                </p>
              )}
            </div>

            {/* ── Manual model lists (only when Auto is off) ── */}
            <AnimatePresence initial={false}>
              {!autoMode && (
                <motion.div
                  key="manual-models"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <div className="border-t border-slate/20" />

                  {/* Chat */}
                  <div className="px-3 pt-2 pb-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
                      Chat
                    </span>
                  </div>
                  {CHAT_MODELS.map((m) => (
                    <ModelRow
                      key={m.id}
                      model={m}
                      isSelected={m.id === selectedModel}
                      onSelect={() => onSelectModel(m.id)}
                    />
                  ))}

                  <div className="border-t border-slate/20 my-1" />

                  {/* Image */}
                  <div className="px-3 pt-1 pb-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
                      Image
                    </span>
                  </div>
                  {IMAGE_MODELS.map((m) => (
                    <ModelRow
                      key={m.id}
                      model={m}
                      isSelected={m.id === selectedImageModel}
                      onSelect={() => onSelectImageModel(m.id)}
                    />
                  ))}

                  <div className="pb-1" />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
