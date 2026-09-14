import { TOOL_BY_KEY } from "@/lib/tools/intake";

/**
 * A heading, one line, the form.
 *
 * No "what you get" list: anyone here already clicked through, so they were
 * sold before they arrived, and selling past the close costs attention the
 * form needs. The one remaining sentence says what Blot does, not why it is
 * worth doing.
 *
 * `heading` exists because a nav item and a page title have different length
 * budgets: `tool.name` has to sit in a dropdown beside other tool names and
 * stay scannable, while the h1 has a whole line to itself and can say which
 * kind of page this tool is for. Defaults to the name.
 */
export default function ToolPageBody({ toolKey, heading, promise, children }) {
  const tool = TOOL_BY_KEY[toolKey];

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-20">
      <h1 className="text-3xl font-semibold text-ink sm:text-4xl">{heading || tool.name}</h1>
      <p className="mt-3 text-lg leading-relaxed text-slate">{promise}</p>

      <div className="mt-10">{children}</div>
    </div>
  );
}
