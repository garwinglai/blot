"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// The overview read. The model writes it as markdown and decides the structure
// (lead sentence, bulleted breakdown, bold labels) — we render it faithfully,
// styled dark on ink so it's easy to read. Native list markers handle both
// bulleted and numbered lists; the model chooses which fits.
const components = {
  p: ({ children }) => <p className="text-[15px] text-ink/90 leading-relaxed mb-2.5 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="list-disc list-outside pl-5 my-2.5 space-y-2 text-[14px] text-ink/85 marker:text-plum/50 [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal list-outside pl-5 my-2.5 space-y-2 text-[14px] text-ink/85 marker:text-slate [&_li]:leading-relaxed [&_li>p]:inline [&_li>p]:mb-0">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  h3: ({ children }) => <h3 className="text-[13px] font-semibold text-ink mt-4 mb-1.5">{children}</h3>,
};

export default function ReportSummary({ text }) {
  if (!text) return null;
  return (
    <div className="mt-3">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{text}</ReactMarkdown>
    </div>
  );
}
