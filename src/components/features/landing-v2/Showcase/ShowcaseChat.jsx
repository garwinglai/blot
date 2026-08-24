"use client";

import { motion } from "framer-motion";
import { BlotAvatar, PersonAvatar } from "./ShowcaseAvatar";
import ChatThumbs from "./ChatThumbs";
import ShowcaseComposer from "./ShowcaseComposer";

// The product's own mention colours, borrowed the same way the hero borrows
// them, so the first thing a visitor learns about "@" is already true.
const TOKEN_CLASS = { product: "nav-glow-text font-medium", asset: "text-grape font-medium" };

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

// ⚠️ THE BUBBLE IS THE PRODUCT'S, EXACTLY: bg-coal, text-cream, and the
// asymmetric 12px 12px 12px 0 radius that puts the tail at the bottom LEFT.
// Both sides are left-aligned here for the same reason they are in the app —
// this is a thread, not two people texting — and flipping the user to the right
// would teach a chat layout Blot does not have.
function Turn({ turn, who, delay }) {
  const isUser = turn.from === "user";
  // ⚠️ WHO IS ASKING IS A LABEL ON THE MESSAGE, in exactly the register Blot's
  // "Analyzing" / "Planning" uses on the reply underneath. It lived in a strip
  // below the frame, which spent the proof on the band a reader has already left
  // by the time the panel has landed. Same weight, same colour, same position on
  // both sides, so the two speakers introduce themselves the same way and the
  // reader learns the pattern once.
  const label = isUser ? `${who.role} · ${who.category}` : turn.label;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut", delay }}
      className="flex gap-2.5"
    >
      {isUser ? <PersonAvatar face={who.face} role={who.role} /> : <BlotAvatar />}

      <div className="min-w-0 flex-1 pt-0.5">
        {label && (
          <p className="mb-1 truncate text-[10px] font-medium text-slate/70">{label}</p>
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
            <Words text={turn.text} segments={turn.segments} />
          </p>
        )}
      </div>
    </motion.div>
  );
}

// The chat half of the frame. Two turns, and the ENTRANCE IS THE READING ORDER:
// the ask lands first, the answer 140ms later, and ShowcaseFrame holds the panel
// back until both have. On desktop the panel sits to the LEFT of this column, so
// position alone would walk a reader from the payoff back to the question.
// Motion supplies the order the geometry can't, without moving the geometry.
export default function ShowcaseChat({ scene }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-2.5 px-3 pb-2.5 pt-2.5 md:gap-4 md:px-5 md:pb-4 md:pt-5">
        {scene.chat.map((turn, i) => (
          <Turn key={`${scene.key}-${i}`} turn={turn} who={scene.who} delay={i * 0.14} />
        ))}
      </div>
      <ShowcaseComposer />
    </div>
  );
}
