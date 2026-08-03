"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  CheckIcon,
  PhotoIcon,
  FilmIcon,
  CpuChipIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import PriceTier from "./PriceTier";

/**
 * One combined "AI Models" selector for all three generation surfaces. Two levels:
 *   Level 1 — three category rows: [Auto toggle] [icon · category/state] [›]
 *             The row names the SURFACE ("Chat"), and the line under it names the
 *             STATE — "Auto", or the model they pinned. That ordering is the point:
 *             a user scanning the menu is looking for which surface to change, and
 *             then for what it is set to right now.
 *   Level 2 — click a row to drill into that category's model list and pick one.
 *
 * Chat leads because it is the surface users touch on every turn; image and video
 * only matter once they are generating.
 *
 * Model ids match the server catalogs (IMAGE_GEN_MODELS, REEL_MODELS, and the
 * chat model registry) — the ids are the contract, the rest is display metadata.
 * The LLM never picks a model; the user does, or Auto resolves one server-side.
 */
const CATEGORIES = [
  {
    key: "chat",
    label: "Chat",
    icon: CpuChipIcon,
    models: [
      { id: "claude-sonnet",         name: "Claude Sonnet 4.6",     desc: "Creative quality", tier: 3 },
      { id: "gpt-5.2",               name: "GPT-5.2",               desc: "All-around",       tier: 2 },
      { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", desc: "Fast & cheap",     tier: 1 },
    ],
  },
  {
    key: "image",
    label: "Image",
    icon: PhotoIcon,
    models: [
      { id: "nanobanana",  name: "Nano Banana",      desc: "Gemini · product + text",     tier: 2 },
      { id: "seedream4",   name: "Seedream 4",       desc: "ByteDance · value",           tier: 1 },
      { id: "fluxkontext", name: "Flux Kontext Max", desc: "Black Forest · top fidelity", tier: 3 },
    ],
  },
  {
    key: "video",
    label: "Video",
    icon: FilmIcon,
    models: [
      { id: "seedance", name: "Seedance 2.0", desc: "ByteDance · short-form", tier: 1 },
      { id: "kling3",   name: "Kling 3.0",    desc: "Cinematic motion",       tier: 2 },
      { id: "veo3",     name: "Veo 3.1",      desc: "Google · top realism",   tier: 3 },
    ],
  },
];

function modelById(models, id) {
  return models.find((m) => m.id === id) || models[0];
}

/** Compact auto switch — stops propagation so toggling doesn't drill into the row. */
function AutoToggle({ on, onToggle }) {
  const toggle = (e) => {
    e.stopPropagation();
    onToggle();
  };
  return (
    <div
      role="switch"
      aria-checked={on}
      tabIndex={0}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle(e);
        }
      }}
      title={on ? "Auto — Blot picks the best model" : "Turn on Auto"}
      className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-all cursor-pointer ${
        on ? "nav-glow-dot" : "bg-slate/30"
      }`}
    >
      <motion.span
        className="pointer-events-none inline-block h-3 w-3 rounded-full bg-paper shadow-sm mt-0.5"
        animate={{ x: on ? 14 : 2 }}
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
      />
    </div>
  );
}

/**
 * Level-1 category row: the surface on top, its current state underneath.
 *
 * On Auto the state line reads exactly "Auto" and nothing more. It deliberately
 * does NOT name a model: Auto resolves per turn on the server (a video
 * attachment, a planning turn, and a quick question do not land on the same
 * model), so printing one id here would be a guess that reads as a promise.
 */
function CategoryRow({ category, selection, onToggleAuto, onOpen }) {
  const { models, icon: Icon, label } = category;
  const state = selection.auto ? "Auto" : modelById(models, selection.model).name;
  return (
    <button
      onClick={onOpen}
      className="flex items-center gap-2.5 w-full px-3 py-2 text-left transition-colors hover:bg-slate/20"
    >
      <AutoToggle on={selection.auto} onToggle={onToggleAuto} />
      <Icon className="w-3.5 h-3.5 text-slate/50 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-xs leading-tight font-medium text-cream">{label}</div>
        <div
          className={`text-[10px] leading-tight mt-0.5 truncate ${
            selection.auto ? "nav-glow-text" : "text-slate/50"
          }`}
        >
          {state}
        </div>
      </div>
      <ChevronRightIcon className="w-3.5 h-3.5 text-slate/40 shrink-0" />
    </button>
  );
}

/** Level-2 drill-in model list for one category. */
function ModelList({ category, selection, onPick, onBack }) {
  const { models, icon: Icon, label } = category;
  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 w-full px-3 pt-2 pb-1.5 text-left hover:bg-slate/10 transition-colors"
      >
        <ChevronLeftIcon className="w-3.5 h-3.5 text-slate/50" />
        <Icon className="w-3.5 h-3.5 text-slate/40" />
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
          {label} model
        </span>
      </button>
      {models.map((m) => {
        const isSelected = !selection.auto && m.id === selection.model;
        return (
          <button
            key={m.id}
            onClick={() => onPick(m.id)}
            className="flex items-center justify-between gap-3 w-full px-3 py-2 text-left transition-colors hover:bg-slate/20"
          >
            <div className="flex items-center gap-2 min-w-0">
              {isSelected ? (
                <CheckIcon className="w-3.5 h-3.5 text-grape shrink-0" />
              ) : (
                <span className="w-3.5 shrink-0" />
              )}
              <div className="min-w-0">
                <div className={`text-xs leading-tight ${isSelected ? "text-cream font-medium" : "text-cream/80"}`}>
                  {m.name}
                </div>
                <div className="text-[10px] text-slate/50 leading-tight mt-0.5 truncate">{m.desc}</div>
              </div>
            </div>
            <PriceTier tier={m.tier} className="shrink-0" />
          </button>
        );
      })}
    </div>
  );
}

export default function AIModelsSelector({ selections, onSelect, onToggleAuto }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeKey, setActiveKey] = useState(null); // drill-in category, or null for the overview
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setActiveKey(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const active = CATEGORIES.find((c) => c.key === activeKey);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen((v) => !v);
          setActiveKey(null);
        }}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors"
        title="AI models"
      >
        <span className="text-xs text-cream/90">AI Models</span>
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute bottom-full right-0 mb-2 bg-coal border border-slate/30 rounded-lg overflow-hidden z-50 min-w-[260px]"
          >
            {active ? (
              <ModelList
                category={active}
                selection={selections[active.key]}
                onPick={(id) => {
                  onSelect(active.key, id);
                  setActiveKey(null);
                }}
                onBack={() => setActiveKey(null)}
              />
            ) : (
              <>
                <div className="px-3 pt-2 pb-1 flex items-center gap-1.5">
                  <SparklesIcon className="w-3.5 h-3.5 text-slate/40" />
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
                    AI Models
                  </span>
                </div>
                {CATEGORIES.map((c) => (
                  <CategoryRow
                    key={c.key}
                    category={c}
                    selection={selections[c.key]}
                    onToggleAuto={() => onToggleAuto(c.key)}
                    onOpen={() => setActiveKey(c.key)}
                  />
                ))}
                <div className="pb-1" />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
