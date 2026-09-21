"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

// Three settings: "light", "dark", and "system" (follow the OS). System is the
// default — nothing stored means we inherit the laptop. "light" and "dark" are
// only ever written by an explicit choice in the theme switcher. Must stay in
// sync with themeScript in (platform)/layout.jsx, which applies the same rule
// before first paint.
const STORAGE_KEY = "blot-theme"; // "light" | "dark" | "system"

const ThemeContext = createContext(null);

function readMode() {
  if (typeof window === "undefined") return "system";
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function systemPrefersDark() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveDark(mode) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return systemPrefersDark();
}

function applyDark(dark) {
  document.documentElement.classList.toggle("dark", dark);
}

// Scopes dark mode to the authenticated platform: applies the user's saved
// preference on mount and strips `.dark` on unmount, so navigating out to the
// public marketing pages always lands in light mode.
export function ThemeProvider({ children }) {
  const [mode, setMode] = useState("system");
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const next = readMode();
    setMode(next);
    setIsDark(resolveDark(next));
    setMounted(true);
    applyDark(resolveDark(next));
    return () => document.documentElement.classList.remove("dark");
  }, []);

  // On "system", the OS can change under us (sunset, a manual flip in macOS
  // settings) while the tab stays open. Without this the page keeps the theme
  // it happened to load with.
  useEffect(() => {
    if (mode !== "system" || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e) => {
      setIsDark(e.matches);
      applyDark(e.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  const setThemeMode = useCallback((next) => {
    const dark = resolveDark(next);
    setMode(next);
    setIsDark(dark);
    applyDark(dark);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  // Kept for callers that only care about the resolved theme. Picking a
  // concrete side always leaves "system" behind, which is what a person
  // reaching for a light/dark switch means.
  const setDark = useCallback((dark) => setThemeMode(dark ? "dark" : "light"), [setThemeMode]);

  const toggle = useCallback(() => setDark(!isDark), [isDark, setDark]);

  return (
    <ThemeContext.Provider value={{ mode, isDark, mounted, setThemeMode, setDark, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
