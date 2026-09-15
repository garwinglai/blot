"use client";

import { ArrowRightIcon } from "@heroicons/react/20/solid";

/** The words inside a markdown link, however the renderer nested them. */
export function linkText(node) {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(linkText).join("");
  return node?.props?.children ? linkText(node.props.children) : "";
}

/**
 * A reply the owner can send with one tap, as a full-width row under Blot's message.
 * The AI writes [label](/action/go), where the label says what tapping starts ("Approve
 * and draft the ad images") and is sent as the reply, or [label](/action/say?text=...),
 * which sends `text`.
 *
 * Same plum wash and edge as the working checklist, so the two read as one family: that
 * box is Blot's turn, this one is theirs. `stale` disables it once the conversation has
 * moved past the message. `onClick` makes it a tab that does something other than send
 * a reply, like opening a panel, so every tap-to-choose row in chat looks the same.
 */
export default function ActionTab({ label, reply = label, onSendMessage, onClick, stale }) {
  const act = onClick || (onSendMessage && reply ? () => onSendMessage(reply) : null);
  const disabled = !act || stale;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={act || undefined}
      title={stale ? "You've already moved past this. Start a new turn to continue." : undefined}
      className="group mt-2 flex w-full items-center justify-between gap-3 rounded-xl border border-plum/25 bg-plum/[0.06] px-4 py-3 text-left text-sm font-semibold text-plum transition-colors hover:border-plum/45 hover:bg-plum/[0.12] disabled:cursor-default disabled:opacity-50 disabled:hover:border-plum/25 disabled:hover:bg-plum/[0.06] cursor-pointer"
    >
      <span>{label}</span>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-plum text-on-plum">
        <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
      </span>
    </button>
  );
}
