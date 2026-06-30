"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import ReportChart from "./ReportChart";

// Blot's written read — free-form MARKDOWN it composed however it judged best for the
// owner: prose, tables, lists, headings, plus two embeddable fences it can drop inline:
//   ```chart  → a recharts bar/line from the JSON it wrote
//   ```creative → the actual ad image, resolved by ref (the model never echoes the
//                 long signed URL — it just names the ad, we look it up in `visuals`)
// Everything else renders as faithful GFM.

function Creative({ refs, creatives }) {
  const wanted = String(refs)
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const items = wanted.map((ref) => (creatives || []).find((c) => c.ref === ref)).filter((c) => c?.urls?.length);
  if (!items.length) return null;
  return (
    <div className="my-3 flex flex-wrap items-start gap-3">
      {items.map((c) => (
        <figure key={c.ref} className="flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={c.urls[0]} alt={c.name || "ad creative"} className="w-32 h-32 rounded-lg object-cover ring-1 ring-slate/15" loading="lazy" />
          {c.name && <figcaption className="text-[10px] text-slate max-w-32 truncate">{c.name}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

export default function ReportBody({ body, visuals }) {
  if (!body) return null;

  const components = {
    p: ({ children }) => <p className="text-[13px] text-ink/80 leading-relaxed mb-3 last:mb-0">{children}</p>,
    // Emphasis is a gentle lift (medium + full ink), not another bold competing with the
    // section headers. Section headers (h2) are the only true bold — the scannable skeleton.
    strong: ({ children }) => <strong className="font-medium text-ink">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    a: ({ children, href }) => (
      <a href={href} target="_blank" rel="noreferrer" className="text-plum underline underline-offset-2">
        {children}
      </a>
    ),
    // Section header — bold + generous top space is the anchor the eye scans for (no
    // divider rule). first:mt-1 keeps the opening header from over-spacing.
    h2: ({ children }) => (
      <h2 className="text-[14px] font-semibold text-ink tracking-tight mt-7 mb-2 first:mt-1">{children}</h2>
    ),
    // Sub-point within a section — bold, lighter in the hierarchy.
    h3: ({ children }) => <h3 className="text-[13px] font-semibold text-ink mt-5 mb-1.5">{children}</h3>,
    hr: () => <hr className="my-6 border-0 border-t border-slate/10" />,
    ul: ({ children }) => (
      <ul className="list-disc list-outside pl-5 my-3 space-y-1.5 text-[13px] text-ink/85 marker:text-plum/50 [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="list-decimal list-outside pl-5 my-3 space-y-1.5 text-[13px] text-ink/85 marker:text-slate [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0">
        {children}
      </ol>
    ),
    li: ({ children }) => <li className="pl-1">{children}</li>,
    blockquote: ({ children }) => <blockquote className="border-l-2 border-slate/25 pl-3 my-3 text-ink/70 italic">{children}</blockquote>,
    table: ({ children }) => (
      <div className="my-4 overflow-x-auto rounded-lg border border-silver/40">
        <table className="w-full text-[12.5px] text-ink border-collapse">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-silver/30 text-left">{children}</thead>,
    tbody: ({ children }) => <tbody>{children}</tbody>,
    tr: ({ children }) => <tr className="border-b border-silver/30 last:border-b-0 align-middle">{children}</tr>,
    th: ({ children }) => (
      <th className="px-2.5 py-1.5 font-semibold text-[11px] uppercase tracking-[0.04em] text-slate/80 text-left whitespace-nowrap">{children}</th>
    ),
    td: ({ children }) => <td className="px-2.5 py-2 text-ink/85 align-middle whitespace-nowrap">{children}</td>,
    // Block fences render bare (no gray code box) so chart/creative sit cleanly in the flow.
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const lang = /language-(\w+)/.exec(className || "")?.[1];
      const content = String(children).replace(/\n$/, "");
      if (lang === "chart") return <ReportChart spec={content} />;
      if (lang === "creative") return <Creative refs={content} creatives={visuals?.creatives} />;
      if (!lang) return <code className="rounded bg-slate/10 px-1 py-0.5 text-[12.5px] text-ink/90">{children}</code>;
      return <code className={className}>{children}</code>;
    },
  };

  return (
    <div className="mt-1">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {body}
      </ReactMarkdown>
    </div>
  );
}
