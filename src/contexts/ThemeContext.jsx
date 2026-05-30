"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

// Absence of a stored value means "follow the OS preference".
const STORAGE_KEY = "blot-theme"; // "light" | "dark"

const ThemeContext = createContext(null);

function readPreferredDark() {
  if (typeof window === "undefined") return false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark") return true;
    if (saved === "light") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

function applyDark(dark) {
  document.documentElement.classList.toggle("dark", dark);
}

// Scopes dark mode to the authenticated platform: applies the user's saved
// (or system) preference on mount and strips `.dark` on unmount, so navigating
// out to the public marketing pages always lands in light mode.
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

  // Track the OS preference only while the user hasn't chosen explicitly.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e) => {
      try {
        if (!localStorage.getItem(STORAGE_KEY)) {
          setIsDark(e.matches);
          applyDark(e.matches);
        }
      } catch {
        // ignore
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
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
