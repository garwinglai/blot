/**
 * Each tool says what it is doing the moment it starts, on the same channel as its checklist.
 *
 * ⚠️ TWO SPINNERS FOR ONE AD (production 2026-10-10): "Drawing your ad" and "Designing your ad..."
 * spun side by side for the same work. The AI SDK runs a tool as soon as its call is read, and the
 * tool's checklist goes straight to the client (emitSSE), while the status line for that call waits
 * for the stream reader (chatStreamUnified's tool-call part). The checklist landed first, attached
 * to the step before it, and the status line arrived after as a row of its own. Sent from here,
 * the status line is always first; the reader's copy is the same label, which the client ignores.
 */
import { TOOL_THINKING_STEPS, TOOL_REPEAT_STEPS } from "./constants";

/**
 * The status line for a tool call: its repeat line when the turn already ran it. A merged tool
 * (step 3, 2026-10-31) says what this call does, by its action: `tool.action` first, then the tool.
 * Pure.
 */
export function toolStepLabel(toolName, calledBefore, input = null) {
  const action = input?.action || input?.target;
  return (calledBefore && TOOL_REPEAT_STEPS[toolName])
    || (action && TOOL_THINKING_STEPS[`${toolName}.${action}`])
    || TOOL_THINKING_STEPS[toolName] || "Processing your request...";
}

/** The same tools, each announcing its status line before it runs. */
export function announceTools(tools, emitSSE) {
  if (typeof emitSSE !== "function") return tools;
  const called = new Set();
  return Object.fromEntries(Object.entries(tools).map(([name, t]) => {
    if (typeof t?.execute !== "function") return [name, t];
    const execute = (...args) => {
      emitSSE({ type: "thinking", step: toolStepLabel(name, called.has(name), args[0]) });
      called.add(name);
      return t.execute(...args);
    };
    return [name, { ...t, execute }];
  }));
}
