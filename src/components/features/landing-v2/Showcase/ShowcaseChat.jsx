"use client";

import { useRef } from "react";
import { motion } from "framer-motion";
import { BlotAvatar, PersonAvatar } from "./ShowcaseAvatar";
import ChatThumbs from "./ChatThumbs";
import ShowcaseComposer from "./ShowcaseComposer";
import useChatPlayback from "./useChatPlayback";

const TOKEN_CLASS = { product: "text-plum font-medium", asset: "text-grape font-medium" };

function Words({ text, segments }) {
  if (!segments) return text;
  return segments.map((seg, i) =>
    seg.kind ? (
      <span key={i} className={TOKEN_CLASS[seg.kind]}>{seg.t}</span>
    ) : (
      <span key={i}>{seg.t}</span>
    ),
  );
}

/**
 * Blot's "still working" state, in the three seconds before the reply starts.
 *
 * ⚠️ Three dots, not a spinner: a spinner says the software is busy, dots say a
 * party to the conversation is composing, which is the fiction this frame
 * sells. They also stop cleanly under reduced motion instead of needing to be
 * swapped for something else.
 */
function Thinking() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="block h-1.5 w-1.5 rounded-full bg-slate"
          animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

function Turn({ turn, who, children }) {
  const isUser = turn.from === "user";
  const label = isUser ? `${who.role} · ${who.category}` : turn.label;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="flex gap-2.5"
    >
      {isUser ? <PersonAvatar face={who.face} role={who.role} /> : <BlotAvatar />}

      <div className="min-w-0 flex-1 pt-0.5">
        {label && (
          <p className="mb-1 truncate text-[10px] font-medium text-slate">{label}</p>
        )}
        {isUser ? (
          <div
            className="inline-block max-w-full bg-coal px-3 py-2 text-[12px] leading-snug text-cream md:px-3.5 md:py-2.5 md:text-[13px]"
            style={{ borderRadius: "12px 12px 12px 0" }}
          >
            <ChatThumbs thumbs={turn.thumbs} />
            <Words text={turn.text} segments={turn.segments} />
          </div>
        ) : (
          <p className="text-[12px] leading-snug text-ink/80 md:text-[13px] md:leading-relaxed">
            {children}
          </p>
        )}
      </div>
    </motion.div>
  );
}

/**
 * The conversation, played rather than printed: the person's message posts,
 * Blot thinks, then the reply streams in word by word, the same thing the real
 * product does rather than a static transcript fading in.
 *
 * ⚠️ The streaming paragraph's `min-h` reserves the space the finished reply
 * will need, so the chat column doesn't grow line by line and push the
 * composer down the card as words arrive. The frame is a fixed 456px from md,
 * so any growth here is visible movement in a section that's otherwise still.
 *
 * The left panel is not sequenced with this, on purpose: revealing it only
 * after the reply lands would leave half the frame empty for three seconds in
 * a section most readers scroll past.
 */
export default function ShowcaseChat({ scene }) {
  const containerRef = useRef(null);
  const { phase, words } = useChatPlayback(scene, containerRef);

  const userTurn = scene.chat.find((t) => t.from === "user");
  const blotTurn = scene.chat.find((t) => t.from === "blot");

  const showUser = phase !== "idle";
  const showBlot = phase === "thinking" || phase === "streaming" || phase === "done";
  const full = blotTurn?.text ?? "";
  const shown =
    phase === "done" ? full : full.split(" ").slice(0, words).join(" ");

  return (
    <div ref={containerRef} className="flex h-full flex-col">
      <div className="flex flex-col gap-2.5 px-3 pb-2.5 pt-2.5 md:gap-4 md:px-5 md:pb-4 md:pt-5">
        {showUser && userTurn && <Turn turn={userTurn} who={scene.who} />}

        {showBlot && blotTurn && (
          <Turn turn={blotTurn} who={scene.who}>
            {/* The full reply renders invisibly to reserve its height, and the
                live content lays over it. A pixel min-height can't do this job
                since the reply wraps to a different number of lines at every
                width; measuring the actual text is the only version that's
                right at every breakpoint. */}
            <span className="relative block">
              <span className="invisible" aria-hidden="true">
                {full}
              </span>
              <span className="absolute inset-0">
                {phase === "thinking" ? <Thinking /> : shown}
              </span>
            </span>
          </Turn>
        )}
      </div>

      <ShowcaseComposer />
    </div>
  );
}
