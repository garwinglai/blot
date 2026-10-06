"use client";

import { useEffect, useRef } from "react";

// What the user asked for, in their words. A typed edit keeps its prompt; the
// one-tap ops (background removal, reshape) are named by their label, since a
// reshape's stored prompt is the long instruction the model got.
function askFor(entry) {
  if (entry.label === "AI edit") return entry.prompt || "AI edit";
  if (entry.label === "Background removed") return "Remove background";
  const reshaped = /^Reshaped (.+)$/.exec(entry.label || "");
  return reshaped ? `Make it ${reshaped[1]}` : entry.label;
}

function Version({ entry, n, current, onSelect, note }) {
  return (
    <div className="flex items-start gap-2.5">
      <button
        type="button"
        onClick={() => onSelect(entry)}
        aria-label={`Show version ${n}`}
        aria-current={current}
        className={`shrink-0 w-16 rounded-lg overflow-hidden border-2 transition-colors ${current ? "border-plum" : "border-transparent hover:border-slate/30"}`}
      >
        <img src={entry.url} alt="" className="block w-full h-auto" />
      </button>
      <div className="pt-0.5 text-[12.5px] leading-snug text-slate">
        <p className="text-[13px] font-medium text-ink">{n === 1 ? "Original" : `Version ${n}`}</p>
        <p>{note || (current ? "Showing now" : "Click to go back")}</p>
      </div>
    </div>
  );
}

function Ask({ text, marked }) {
  return (
    <div className="self-end max-w-[85%] rounded-xl rounded-br-sm bg-plum/10 px-3 py-2 text-[13px] text-ink">
      {text}
      {marked && <p className="mt-0.5 text-[11.5px] text-slate">In the marked area</p>}
    </div>
  );
}

/**
 * The edit history as a short conversation: each ask, then the picture it made.
 * Clicking a picture makes it the active version, so going back is one click.
 */
export default function EditThread({ history, currentId, onSelect, pending }) {
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [history.length, pending]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-3.5">
      {history.map((entry, i) => (
        <div key={entry.id} className="flex flex-col gap-2.5">
          {i > 0 && entry.source === "generated" && <Ask text={askFor(entry)} marked={entry.marked} />}
          <Version
            entry={entry}
            n={i + 1}
            current={entry.id === currentId}
            onSelect={onSelect}
            note={i === 0 && history.length === 1
              ? "Say what to change. To point at a spot, paint over it with the brush."
              : entry.source === "imported" && i > 0 ? "Added image" : null}
          />
        </div>
      ))}
      {pending && (
        <>
          <Ask text={pending.text} marked={pending.marked} />
          <p className="text-[12.5px] text-slate">Working on it…</p>
        </>
      )}
      <div ref={endRef} />
    </div>
  );
}
