import { TOOL_BY_KEY } from "@/lib/tools/intake";

/**
 * A heading, one line, the form.
 *
 * ⚠️ THE "WHAT YOU GET" LIST IS GONE AND SHOULD STAY GONE. It was four bullets
 * arguing for a thing that takes thirty seconds to just do — and every line of it
 * was read by someone who had already clicked through to this page, which means
 * they were sold before they arrived. Selling past the close costs attention the
 * form needs.
 *
 * The one remaining sentence says what Blot does, not why it is worth doing.
 *
 * ⚠️ `heading` EXISTS BECAUSE A NAV ITEM AND A PAGE TITLE HAVE DIFFERENT LENGTH
 * BUDGETS. `tool.name` has to sit in a dropdown beside "Analyze ad" and "Analyze
 * campaign" and stay scannable, so it is short. The h1 has a whole line to itself
 * and can afford to say which KIND of page this tool is for — which is worth
 * spending words on, because pointing it at a homepage is the main way to get a
 * disappointing read. Defaults to the name, so the other two tools are unchanged.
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
