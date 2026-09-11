"use client";

import { useEffect, useState } from "react";
import { ClipboardIcon, CheckIcon } from "@heroicons/react/24/outline";

/**
 * The example prompt at the foot of a "Try this" box, ready to take away.
 *
 * ⚠️ IT REPLACED A SENTENCE ABOUT ME. Each box used to end on "I use your product
 * image to generate ads", which is a fact rather than a thing to do — so the box
 * whose whole job is getting somebody to type something closed on a paragraph.
 * This is the same slot, holding the words they can actually send. Owner's call
 * 2026-09-10.
 *
 * ⚠️ IT COPIES, IT DOES NOT SEND, AND IT DOES NOT FILL THE COMPOSER EITHER. Every
 * one of these starts a turn that costs credits and, in the campaign case,
 * produces a plan — so the owner pastes it, reads it, and presses send themselves.
 * Same rule the dock's prompts have always followed.
 *
 * ⚠️ THE "@" IS PART OF THE COPIED STRING, NOT DECORATION. Tagging the product is
 * what makes the answer about their catalogue rather than about a noun, and
 * pasting a prompt that ends in the tag lands them in the composer with the
 * picker already open. See parseInput.
 */
export default function TutorialCopyPrompt({ text }) {
  const [copied, setCopied] = useState(false);

  // The tick is a confirmation, not a state. Clearing it on a timer means the
  // button is ready again the next time somebody looks at it.
  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // ⚠️ SILENT, BECAUSE THE WORDS ARE ALREADY ON SCREEN. A clipboard refusal
      // (an insecure origin, a browser that asks first) leaves the prompt right
      // there to be selected by hand, so an error message would be noise about a
      // convenience rather than about the task.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Prompt copied" : `Copy prompt: ${text}`}
      className="group mt-2.5 flex w-full items-center gap-2 rounded-lg border border-plum/25 bg-paper
        px-2.5 py-2 text-left transition-colors hover:border-plum/50"
    >
      {/* ⚠️ MONO, BECAUSE IT IS A STRING TO REPRODUCE RATHER THAN A SENTENCE TO
          READ. It is the one run of text in the transcript the owner is meant to
          carry somewhere else verbatim, and the "@" has to be unmistakable. */}
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] leading-relaxed text-ink">
        {text}
      </code>
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-plum">
        {copied ? (
          <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ClipboardIcon className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}
