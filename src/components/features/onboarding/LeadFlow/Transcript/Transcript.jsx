"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";

/**
 * The conversation, revealed one line at a time.
 *
 * ⚠️ THE TYPING BEAT IS THEATRE AND IT HAS TO EARN ITS DELAY. Nothing here is
 * waiting on a model — every line is already in memory the instant the visitor
 * taps. The pause exists because four paragraphs appearing at once is a wall of
 * text nobody reads, and a line that arrives as you finish the one above it is
 * read. It is capped low enough that the flow never feels like it is stalling.
 *
 * ⚠️ A RESUMED CONVERSATION DOES NOT REPLAY. Someone who reloads at the
 * integrations card would otherwise sit through ten lines being typed at them
 * again. The first render shows everything already there; only lines that arrive
 * AFTER mount get the beat.
 *
 * ⚠️ THE VISITOR'S OWN TAPS APPEAR INSTANTLY. Making someone wait to see what
 * they just clicked is the one delay that reads as lag rather than as pacing.
 */

// Roughly reading speed, floored so a short line still lands as a separate beat
// and capped so a long one never feels like a hang.
const beatFor = (message) =>
  message.from === "you" ? 0 : Math.min(850, 260 + message.text.length * 7);

function Bubble({ message }) {
  const isYou = message.from === "you";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
      className={isYou ? "flex justify-end py-1.5" : "py-1.5"}
    >
      {/* ⚠️ bg-raised, NOT bg-coal. The platform chat boxes the visitor's turn in
          coal, but coal is a FIXED anchor that does not flip with the theme, and
          this page is force-dark — coal on the dark ground is near enough to
          invisible. A raised surface is the correct token for something floating
          above the page in either theme. See project_dark_mode. */}
      {isYou ? (
        <span
          className="inline-block max-w-[85%] bg-raised px-3.5 py-2 text-sm text-ink"
          style={{ borderRadius: "12px 12px 0 12px" }}
        >
          {message.text}
        </span>
      ) : (
        <p className="max-w-[92%] text-[15px] leading-relaxed text-ink">{message.text}</p>
      )}
    </motion.div>
  );
}

// Tailwind's own `animate-pulse`, staggered with an arbitrary delay, rather than
// a hand-rolled keyframe: nothing new lands in globals.css for three dots, and
// the utility carries the reduced-motion behaviour the framework already sets up.
const DOT_DELAYS = ["", "[animation-delay:180ms]", "[animation-delay:360ms]"];

function Typing() {
  return (
    <div className="flex items-center gap-1 py-3" aria-label="Blot is typing">
      {DOT_DELAYS.map((delay, i) => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full bg-slate/60 animate-pulse ${delay}`} />
      ))}
    </div>
  );
}

export default function Transcript({ messages, children }) {
  // Everything already present at mount is already read. Only growth gets paced.
  const [revealed, setRevealed] = useState(messages.length);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (revealed >= messages.length) return undefined;
    const timer = setTimeout(() => setRevealed((n) => n + 1), beatFor(messages[revealed]));
    return () => clearTimeout(timer);
  }, [revealed, messages]);

  // A transcript that got SHORTER means the copy changed under a stored event
  // list. Snap rather than sit on an index past the end.
  useEffect(() => {
    if (revealed > messages.length) setRevealed(messages.length);
  }, [revealed, messages.length]);

  const pending = revealed < messages.length;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [revealed, pending]);

  return (
    <div className="flex flex-col">
      {messages.slice(0, revealed).map((message) => (
        <Bubble key={message.id} message={message} />
      ))}
      {pending && <Typing />}
      {/* The card waits for the conversation to finish arriving. Offering the
          next choice while Blot is still mid-sentence asks someone to answer a
          question they have not been asked yet. */}
      {!pending && children}
      <div ref={bottomRef} />
    </div>
  );
}
