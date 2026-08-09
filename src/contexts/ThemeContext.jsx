"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

// Light is the default. Only an explicit "dark" the user toggled turns it on —
// the OS preference is deliberately ignored so a dark-mode laptop still opens
// Blot in light.
const STORAGE_KEY = "blot-theme"; // "light" | "dark"

const ThemeContext = createContext(null);

function readPreferredDark() {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark";
  } catch {
    return false;
  }
}

function applyDark(dark) {
  document.documentElement.classList.toggle("dark", dark);
}

// Scopes dark mode to the authenticated platform: applies the user's saved
// preference on mount and strips `.dark` on unmount, so navigating out to the
// public marketing pages always lands in light mode.
export function ThemeProvider({ children }) {
  const [isDark, setIsDark] = useState(false);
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
