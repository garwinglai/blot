"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { TOOL_BY_KEY } from "@/lib/tools/intake";
import { SEVERITY_WORDS, countLine, presentVerdict } from "@/lib/tools/resultShape";
import { callToAction } from "@/lib/tools/callToAction";
import { hostOf } from "@/lib/utils/webUrl";
import LandingReport from "./LandingReport";
import { signupPath } from "@/lib/auth/signupPath";

/**
 * One renderer for all three tools, because all three produce the same thing.
 *
 * ⚠️ THE FINDINGS ARE THE PAGE. Not a teaser, not a blurred list with a signup
 * over it. The whole bet is that showing an owner one piece of real work is a
 * better argument than describing three — so the verification email is the wall
 * and there is not a second one behind it.
 *
 * ⚠️ NO SCORE, ANYWHERE. There is nothing honest to divide by
 * (feedback_no_invented_scores), and a number out of a hundred is the single
 * fastest way to look like every other free scanner on the internet.
 */

const TONE = {
  good: "text-plum",
  warn: "text-apricot-deep",
  bad: "text-apricot-deep",
};

const SEVERITY_BAR = {
  critical: "bg-apricot",
  important: "bg-apricot/60",
  minor: "bg-silver",
};

function Finding({ finding }) {
  return (
    <li className="flex gap-4">
      <span
        className={`mt-1.5 h-full w-0.5 shrink-0 rounded-full ${SEVERITY_BAR[finding.severity] || SEVERITY_BAR.minor}`}
        aria-hidden
      />
      <div className="pb-6">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-base font-semibold text-ink">{finding.action || finding.issue}</h3>
          <span className="text-xs uppercase tracking-wide text-slate">
            {SEVERITY_WORDS[finding.severity] || SEVERITY_WORDS.minor}
          </span>
        </div>
        {finding.issue && <p className="mt-1.5 text-slate leading-relaxed">{finding.issue}</p>}
        {finding.fix && <p className="mt-1.5 text-ink leading-relaxed">{finding.fix}</p>}
      </div>
    </li>
  );
}

/**
 * The ad the critique is about.
 *
 * ⚠️ IT SITS ABOVE THE FINDINGS, NOT BESIDE THEM. Everything below is a sentence
 * about this picture, and a reader who has not seen it yet is reading claims
 * about something they have to imagine. Same reason a page finding carries its
 * own screenshot: the evidence goes with the claim.
 *
 * Removes itself on failure — a swept upload or a failed prune leaves the row
 * pointing at a blob that is gone, and a broken image under a real critique reads
 * as the whole report being broken.
 */
function Creative({ token, run }) {
  const [failed, setFailed] = useState(false);
  if (!token || failed || run.tool !== "ad") return null;

  const src = `/api/tools/creative?token=${encodeURIComponent(token)}`;
  const isVideo = run.input?.media_kind === "video";

  return (
    <figure className="mt-8">
      {isVideo ? (
        <video
          src={src}
          controls
          playsInline
          // Muted by default, which is how the audience this is judged against
          // will see it anyway.
          muted
          onError={() => setFailed(true)}
          className="w-full max-w-md rounded-lg border border-silver"
        />
      ) : (
        /* A plain <img>, not next/image: a token-scoped API route rather than a
           static asset, and routing a credentialed URL through the optimizer
           would put somebody's unreleased ad in a shared cache. */
        <img
          src={src}
          alt="The ad Blot reviewed"
          onError={() => setFailed(true)}
          className="w-full max-w-md rounded-lg border border-silver"
        />
      )}
    </figure>
  );
}

/** The arithmetic the campaign verdict was built on, so the owner can check it. */
function Numbers({ numbers }) {
  if (!numbers) return null;

  const money = (n) => (n == null ? null : `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
  const rows = [
    ["Spent", money(numbers.spend_total)],
    ["Results", numbers.results_total?.toLocaleString?.() ?? null],
    ["Cost per result", money(numbers.cost_per_result)],
    ["Break even at", money(numbers.break_even_cost_per_result)],
    ["Margin per result", money(numbers.margin_per_result)],
    ["Click through rate", numbers.ctr_pct != null ? `${numbers.ctr_pct}%` : null],
    ["Cost per click", money(numbers.cost_per_click)],
    ["CPM", money(numbers.cpm)],
    [
      `Results a week per ${numbers.learning_unit || "ad set"}`,
      numbers.learning_events_per_week != null
        ? `${numbers.learning_events_per_week} against a bar of ${numbers.learning_bar}`
        : null,
    ],
    ["Daily budget to exit learning", money(numbers.daily_budget_needed_to_exit_learning)],
  ].filter(([, value]) => value != null);

  if (!rows.length) return null;

  return (
    <section className="mt-10">
      <h2 className="text-sm font-medium uppercase tracking-wide text-slate">The numbers behind this</h2>
      <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-silver/20 py-2">
            <dt className="text-sm text-slate">{label}</dt>
            <dd className="text-sm font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function ReportView({ run, token }) {
  const result = run?.result;
  const meta = TOOL_BY_KEY[run?.tool];

  if (!result) return null;

  /**
   * A dead page or an unreadable file is a real answer, and the honest thing is
   * to say what happened rather than render an empty report.
   *
   * ⚠️ THE GUARD TESTS THE FINDINGS ARRAY, NOT JUST THE STATUS, AND THAT IS WHAT
   * IT WAS MISSING. It used to read `result.status && result.status !== "ok"`,
   * which is FALSE when status is absent — so a failed run stored as a bare
   * `{ error }` sailed past it and crashed the page on `findings.length`. The
   * visitor got a Next.js error screen instead of the sentence saying what went
   * wrong, on a public page, after clicking a link from their inbox.
   *
   * failRun now writes a complete shape, but rows written before that fix still
   * exist and this renderer is public — so it checks what it is about to use
   * rather than trusting what it was handed.
   */
  if (result.error || !Array.isArray(result.findings) || (result.status && result.status !== "ok")) {
    return (
      <div className="rounded-xl border border-silver bg-raised p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-ink">Blot couldn&apos;t finish this one</h1>
        <p className="mt-3 text-slate leading-relaxed">{result.error || "Something went wrong reading that."}</p>
        <p className="mt-4 text-sm text-slate">
          Email <span className="text-ink">team@blot.dev</span> and we&apos;ll run it by hand.
        </p>
      </div>
    );
  }

  const verdict = presentVerdict(run.tool, result.verdict);
  const counts = countLine(result.findings);
  const target = run.input?.page_url || run.website_url;
  const cta = callToAction(run.tool, result.findings);

  return (
    <article>
      <header>
        <p className="text-sm text-slate">{meta?.name}</p>
        <h1 className={`mt-2 text-3xl font-semibold sm:text-4xl ${TONE[verdict.tone] || "text-ink"}`}>
          {verdict.label}
        </h1>
        <p className="mt-2 text-sm text-slate">
          {hostOf(target)}
          {result.page_type && ` · read as ${result.page_type}`}
          {result.ad_type && ` · ${result.ad_type}`}
          {/* Named so nobody thinks one pair of eyes did both jobs: a clip is
              watched by a different model from the one that judges stills. */}
          {result.viewed_by === "gemini" && " · watched frame by frame"}
        </p>
      </header>

      <Creative token={token} run={run} />

      {result.summary && <p className="mt-6 text-lg leading-relaxed text-ink">{result.summary}</p>}

      {result.significance_notes?.length > 0 && (
        <div className="mt-6 rounded-lg border border-apricot/30 bg-apricot/5 p-4">
          <p className="text-sm font-medium text-ink">Read this before you act on any of it</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-slate">
            {result.significance_notes.map((note) => (
              <li key={note} className="mt-1">{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/**
       * ⚠️ THE PAGE READ GETS THE PRODUCT'S OWN REPORT, NOT THIS ONE. It is the
       * only one of the three whose engine also runs inside the app, so a
       * stranger and a customer are looking at the same analysis — and the
       * generic renderer below was quietly dropping Google's speed number, the
       * effort grade, the cited sources and the above-the-fold comparison. The
       * other two tools have no signed-in twin and this renderer is theirs.
       */}
      {run.tool === "landing_page" ? (
        <LandingReport result={result} token={token} />
      ) : (
        <>
          {result.findings.length > 0 && (
            <section className="mt-10">
              <h2 className="text-sm font-medium uppercase tracking-wide text-slate">
                What to change{counts ? ` · ${counts}` : ""}
              </h2>
              <ul className="mt-4">
                {result.findings.map((finding, i) => (
                  <Finding key={`${finding.action}-${i}`} finding={finding} />
                ))}
              </ul>
            </section>
          )}

          {result.working?.length > 0 && (
            <section className="mt-4">
              <h2 className="text-sm font-medium uppercase tracking-wide text-slate">Already working</h2>
              <ul className="mt-3 list-disc pl-5">
                {result.working.map((item, i) => (
                  <li key={i} className="mt-1.5 text-slate leading-relaxed">
                    {typeof item === "string" ? item : item?.note}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Numbers numbers={result.numbers} />
        </>
      )}

      {/* ⚠️ THE ASK COMES AFTER THE WORK, NEVER BEFORE OR BESIDE IT. A signup
          panel next to the findings turns the report into an ad for itself, which
          is the exact impression this whole feature exists to avoid. */}
      <aside className="mt-14 rounded-xl border border-silver bg-raised p-6 sm:p-8">
        <h2 className="text-xl font-semibold text-ink">{cta.headline}</h2>
        {/* ⚠️ THE CAVEAT SITS ABOVE THE QUESTION, NOT BELOW THE BUTTON. Under the
            button it is small print nobody reads; here it is the setup, and the
            question below becomes the answer to the objection the reader already
            had. Smaller and quieter than both so it frames rather than competes. */}
        <p className="mt-2 text-sm text-slate leading-relaxed">{cta.disclaimer}</p>
        <p className="mt-3 text-ink leading-relaxed">{cta.ask}</p>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Link href={signupPath()}>
            <Button size="lg">{cta.button}</Button>
          </Link>
          <span className="text-sm text-slate">{cta.note}</span>
        </div>
        <p className="mt-4 text-sm">
          <Link href="/tools" className="text-slate underline underline-offset-2 hover:text-ink">
            The other free tools
          </Link>
        </p>
      </aside>

      <p className="mt-8 text-xs text-slate">
        We emailed a copy to {run.email}. This page stays up for 30 days.
      </p>
    </article>
  );
}
