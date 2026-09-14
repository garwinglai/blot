import Link from "next/link";
import { TOOL_CATALOG } from "@/lib/tools/intake";
import { signupPath } from "@/lib/auth/signupPath";

/**
 * The three tools, on one page.
 *
 * The opening paragraph names the catch: every visitor arrives knowing there
 * is one, and a page that pretends otherwise spends their attention on
 * suspicion instead of on the work.
 */
export default function ToolsIndex() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
      <h1 className="text-4xl font-semibold text-ink sm:text-5xl">Free AI tools</h1>
      <p className="mt-4 text-lg leading-relaxed text-slate">
        Three things Blot does for the people who pay for it. One free run each, in exchange for a
        working email address.
      </p>

      <div className="mt-12 flex flex-col gap-4">
        {TOOL_CATALOG.map((tool) => (
          <Link
            key={tool.slug}
            href={`/tools/${tool.slug}`}
            className="group rounded-xl border border-silver bg-raised p-6 transition-colors hover:border-slate sm:p-8"
          >
            <h2 className="text-xl font-semibold text-ink">{tool.name}</h2>
            <p className="mt-2 leading-relaxed text-slate">{tool.blurb}</p>
            <span className="mt-4 inline-block text-sm font-medium text-ink group-hover:text-slate">
              {tool.cta} →
            </span>
          </Link>
        ))}
      </div>

      <p className="mt-12 text-sm leading-relaxed text-slate">
        Each of these is one read, once. Blot does the same thing continuously on live campaigns:
        it writes the ads, watches the numbers daily and tells you what to change while it still
        matters.{" "}
        <Link href={signupPath()} className="text-ink underline underline-offset-2">
          See what it finds on your account
        </Link>
        .
      </p>
    </div>
  );
}
