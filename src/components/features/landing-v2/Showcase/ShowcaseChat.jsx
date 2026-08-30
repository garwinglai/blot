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
 * ⚠️ THREE DOTS, NOT A SPINNER. A spinner says the software is busy; dots in a
 * chat say a party to the conversation is composing, which is the fiction this
 * frame is selling. They also stop dead under reduced motion, where a spinner
 * would have to be removed entirely and leave nothing in its place.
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
 * The conversation, played rather than printed.
 *
 * It used to render both turns at once with a 140ms stagger, which reads as a
 * screenshot fading in. Now the person's message posts, Blot thinks, and the
 * reply streams in word by word — the same thing the real product does, and the
 * difference between showing a transcript and showing the product working.
 *
 * ⚠️ THE HEIGHT IS RESERVED FOR THE FINISHED REPLY. `min-h` on the streaming
 * paragraph holds the space the full text will need, so the chat column does not
 * grow line by line and shove the composer down the card four times a second.
 * The frame is a fixed 456px from md and the composer is pinned below this, so
 * any growth here is visible movement in a section that is otherwise still.
 *
 * ⚠️ THE PANEL ON THE LEFT IS NOT SEQUENCED WITH THIS, on purpose. Revealing it
 * only after the reply lands would be the truer story — the plan IS the answer —
 * but it leaves half the frame empty for three seconds in a section most readers
 * scroll past, and a blank panel reads as broken rather than as pending.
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
            {/* ⚠️ THE FULL REPLY IS RENDERED INVISIBLY TO RESERVE ITS HEIGHT,
                and the live content is laid over it. Without this the paragraph
                grows a line at a time as words arrive, which pushes the composer
                down the card three or four times per play — visible movement in
                a frame that is otherwise fixed at 456px.

                A min-height in pixels cannot do this job: the reply wraps to a
                different number of lines at every width, and the number is not
                knowable without measuring the text. The text measuring itself is
                the only version that is right at every breakpoint. */}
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
