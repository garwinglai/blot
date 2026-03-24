/**
 * Console log capture utility.
 * Patches console.error and console.warn to store recent entries
 * in a circular buffer. Used by the feedback widget to attach context.
 */

const MAX_ENTRIES = 20;
const buffer = [];
let initialized = false;

export function initConsoleCapture() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  const originalError = console.error;
  const originalWarn = console.warn;

  console.error = (...args) => {
    pushEntry("error", args);
    originalError.apply(console, args);
  };

  console.warn = (...args) => {
    pushEntry("warn", args);
    originalWarn.apply(console, args);
  };
}

function safeStringify(obj) {
  try {
    return JSON.stringify(obj).slice(0, 500);
  } catch {
    return String(obj).slice(0, 500);
  }
}

function pushEntry(level, args) {
  const entry = {
    level,
    message: args
      .map((a) =>
        typeof a === "object" ? safeStringify(a) : String(a).slice(0, 500)
      )
      .join(" "),
    timestamp: new Date().toISOString(),
  };

  if (buffer.length >= MAX_ENTRIES) buffer.shift();
  buffer.push(entry);
}

export function getConsoleLogs() {
  return [...buffer];
}
