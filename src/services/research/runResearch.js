/**
 * Running one piece of competitor research, and saying what it is doing while it
 * runs.
 *
 * ⚠️ THE PROGRESS IS STREAMED BECAUSE THE SEARCH TERMS ARE THE POINT. A run
 * takes 40 to 120 seconds, which is far too long for a spinner — but the reason
 * to stream rather than animate a checklist off a timer (the way the landing
 * panel does) is that the terms Blot chose are the single highest-leverage
 * decision in the feature, and every competitor, ad and line of the read is
 * downstream of them. Showing them as they are searched is the moment the owner
 * can see Blot understood their business, and the moment they can tell it did
 * not.
 *
 * ⚠️ ERRORS GO INTO THE STREAM, NOT INTO A STATUS CODE. Once the first progress
 * event is flushed the headers are gone, so a failure after that point cannot be
 * a 500 — a client waiting on a body would just see the connection end and have
 * nothing to say. Every failure is an event.
 */

import { researchCompetitors } from "@/services/onboarding/competitorResearch";
import { storeResearchRun } from "@/services/research/researchRunStore";
import { runWithUsageMeter } from "@/lib/billing/usageContext";

/**
 * ⚠️ FIVE, NOT THE THREE ONBOARDING SHOWS. A stranger being auditioned gets a
 * quick first pass; someone paying for a run has time to spend and a set of
 * three reads as thin. The floor is unchanged — a category with too few real
 * advertisers still says so rather than padding.
 */
export const PANEL_BRANDS = 5;

/** The business, in the shape the research engine's prompts already expect. */
export async function loadResearchBrand(supabase, userId, product) {
  const { data } = await supabase
    .from("business_profiles")
    .select("business_name, business_description, industry, source_url, country")
    .eq("user_id", userId)
    .maybeSingle();

  /**
   * ⚠️ THE PRODUCT IS NO LONGER GLUED ONTO THE FRONT OF THE DESCRIPTION, AND
   * THAT WAS THE WHOLE BUG. Concatenating them made the scope two words at the
   * head of a two-hundred-character brand blurb with nothing marking it as the
   * subject — so the model read the blurb, followed its own "name the trade"
   * rule, and named the trade the blurb talked about most. Measured live on
   * Lollidaystudio (flowers AND balloons AND backdrops, Atlanta): scoping to
   * "flower service" returned "Atlanta balloon installation", "Atlanta backdrop
   * rental", "Atlanta event styling" — WORD FOR WORD what naming no product at
   * all returned. The product was not weighted lightly, it was inert.
   *
   * It travels as its own argument now, and the prompt says which one is the
   * scope and which one is context. The business description still matters: it
   * carries the city and the vocabulary of the trade, and both belong in the
   * terms.
   */
  return {
    brand: {
      analysis: {
        business_name: data?.business_name || null,
        industry: data?.industry || null,
        business_description: data?.business_description || null,
      },
    },
    businessName: data?.business_name || null,
    host: hostOf(data?.source_url),
  };
}

function hostOf(url) {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

/**
 * The research, as a stream of newline-delimited JSON events.
 *
 * Emits `{ step, ... }` while it works and exactly one terminal event: either
 * `{ done: true, run }` or `{ error }`.
 */
export function researchStream({ supabase, user, product, named, keywords = [], country, subject }) {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (obj) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch {
          // The reader went away (tab closed, navigation). Stop trying to talk
          // to it, but let the work finish and still write the row — they paid
          // for it, and it belongs in their history either way.
          closed = true;
        }
      };

      /**
       * ⚠️ THE SHARED HOOK REPLACES A PROGRESS EVENT BY ITS `step`, so every
       * detail an event carries has to be CUMULATIVE. useNDJSONStream keeps one
       * entry per step name — five per-brand events under step "libraries" would
       * collapse to whichever arrived last, and the panel would show one rival
       * instead of the five it read. So the accumulated state is rebuilt and
       * resent each time rather than emitted as a delta.
       */
      const terms = [];
      const libraries = [];
      const progress = (step, detail) => send({ type: "progress", step, ...detail });
      const fail = (error, extra) => send({ type: "error", error, ...extra });

      try {
        const { brand, businessName, host } = await loadResearchBrand(supabase, user.id, product);
        progress("started", { subject });
        const startedAt = Date.now();

        const research = await runWithUsageMeter(
          { userId: user.id, supabase, action: "competitor_research" },
          () => researchCompetitors({
            brand,
            businessName,
            host,
            maxBrands: PANEL_BRANDS,
            // There is an account to bill now, so the four model calls go
            // through the request-scoped meter rather than opting out.
            unmetered: false,
            named,
            keywords,
            product,
            country,
            onProgress: (step, detail) => {
              // Accumulate, then resend the whole list — see the note above.
              if (step === "searching") terms.push(...(detail?.terms || []));
              if (step === "library") libraries.push(detail);
              if (step === "searching") progress("searching", { terms: [...new Set(terms)] });
              else if (step === "library" || step === "libraries") {
                progress("libraries", { read: [...libraries], total: detail?.total ?? libraries.length });
              } else progress(step, detail);
            },
          }),
        );

        if (!research?.brands?.length) {
          // ⚠️ A THIN CATEGORY IS AN ANSWER, NOT AN ERROR. The engine comes back
          // empty rather than padding a set out with advertisers that do not
          // compete, and saying so plainly is worth more than three wrong
          // sections. Nothing is stored: there is no finding to come back to.
          //
          // Checked on `brands.length`, so it covers both shapes the engine can
          // return — null when the search could not run, an empty result with
          // the terms it tried when it ran and found nobody. The onboarding tab
          // tells those apart; here they are the same sentence.
          fail(
            "Blot couldn't find enough real competitors advertising this. "
            + "Try naming a competitor directly, or a different product.",
            { thin: true },
          );
          return;
        }

        progress("saving");
        const run = await storeResearchRun({
          supabase,
          userId: user.id,
          research,
          subject,
          productId: product?.id || null,
          namedCompetitors: named,
          country,
          source: "panel",
          // Recorded so the latency work has something to measure against
          // rather than a stopwatch and a memory.
          durationMs: Date.now() - startedAt,
        });

        if (!run) {
          fail("The research finished but couldn't be saved. Please try again.");
          return;
        }
        /**
         * ⚠️ THE JSONB COLUMNS DO NOT RIDE BACK. The panel takes the id from
         * here and reads the report from /api/research/runs, which rebuilds it
         * from rows; the columns still on this row are the rollback lane and
         * hold only the displayed five. Sending them would hand the client a
         * second, staler copy of the same report and invite something to read it.
         */
        const { brands: _b, market: _m, winners: _w, ...meta } = run;
        send({ type: "result", run: meta });
      } catch (err) {
        console.error("[research/runs POST] failed:", err?.message);
        fail("Something went wrong running that research. Please try again.");
      } finally {
        if (!closed) {
          try { controller.close(); } catch { /* already closed by the reader */ }
        }
      }
    },
  });
}

