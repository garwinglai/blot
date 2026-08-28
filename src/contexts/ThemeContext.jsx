"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

// Dark is the default. Only an explicit "light" the user toggled opts out —
// the OS preference is deliberately ignored, because Blot is dark by identity
// rather than by inheriting whatever the laptop is set to. Must stay in sync
// with themeScript in (platform)/layout.jsx, which applies the same rule
// before first paint.
const STORAGE_KEY = "blot-theme"; // "light" | "dark"

const ThemeContext = createContext(null);

function readPreferredDark() {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(STORAGE_KEY) !== "light";
  } catch {
    return true;
  }
}

function applyDark(dark) {
  document.documentElement.classList.toggle("dark", dark);
}

// Scopes dark mode to the authenticated platform: applies the user's saved
// preference on mount and strips `.dark` on unmount, so navigating out to the
// public marketing pages always lands in light mode.
export function ThemeProvider({ children }) {
  const [isDark, setIsDark] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const dark = readPreferredDark();
    setIsDark(dark);
    setMounted(true);
    applyDark(dark);
    return () => document.documentElement.classList.remove("dark");
  }, []);

  const setDark = useCallback((dark) => {
    setIsDark(dark);
    applyDark(dark);
    try {
      localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(() => setDark(!isDark), [isDark, setDark]);

  return (
    <ThemeContext.Provider value={{ isDark, mounted, setDark, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
