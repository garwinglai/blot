"use client";

import { useCallback } from "react";
import { mutate as globalMutate } from "swr";
import { useTutorial } from "@/contexts/TutorialContext";
import { isPageAuditFresh, productScrapeOutcome } from "@/lib/tutorial/jobStatus";
import { runLandingAudit } from "@/hooks/landingPage/useLandingAudits";

/**
 * The two things the tutorial starts and then walks away from: reading the
 * owner's site for products, and reading their landing page properly.
 *
 * ⚠️ The step marks done on the click, not on the result. Both jobs take a
 * minute or more and run while the conversation carries on.
 *
 * ⚠️ Done is derived from account data (`hasProducts`, `hasFullAudit`), not from
 * the promise, so a reload mid-flight still resolves correctly: the serverless
 * function keeps running and writes its rows regardless of whether a browser is
 * still holding the request.
 *
 * ⚠️ Neither job is ever retried automatically. Both cost real money, and a
 * retry loop on a site that always fails would spend an account's balance on a
 * step nobody is waiting for.
 */
export function useTutorialJobs() {
  /**
   * ⚠️ Failures live in the context, not in this hook, since the step card in
   * the transcript and the jobs row above the composer both call this and must
   * see the same failure rather than each keeping its own copy.
   */
  const { progress, signals, markDone, refresh, jobFailures, noteJobFailure } = useTutorial();
  const failed = jobFailures;

  const started = {
    products: Boolean(progress?.done?.site_scan),
    page: Boolean(progress?.done?.page_scan),
  };
  const skipped = {
    products: Boolean(progress?.skipped?.site_scan),
    page: Boolean(progress?.skipped?.page_scan),
  };

  const startProductScan = useCallback(async () => {
    // A retry clears the last failure, or the card stays on it while this runs.
    noteJobFailure("products", null);
    markDone("site_scan");
    try {
      const res = await fetch("/api/tutorial/scrape-products", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      // See productScrapeOutcome for why a zero count is usually a success.
      const outcome = productScrapeOutcome(res.ok, body);

      /**
       * ⚠️ "Found nothing" is not an error and must not be logged as one. Plenty
       * of real sites have no catalogue anything can read, and that is a correct
       * answer with a handled next step (the card explains it and offers a
       * skip), not a fault worth an uncaught-looking console.error.
       */
      if (outcome === "failed") {
        console.warn("[tutorial] product scrape did not run:", res.status, body);
      }
      /**
       * ⚠️ Both non-ok outcomes still record, `empty` especially. It is what
       * moves the products step off "still working on it" and onto the
       * add-one-by-hand instructions. See `scrapeRunning` in TutorialStepBlock.
       */
      if (outcome !== "ok") {
        noteJobFailure("products", outcome === "empty" ? "empty" : res.status === 402 ? "billing" : body.error || "failed");
      }

      // The Products panel keeps its list in SWR and stays mounted, so nothing
      // would revalidate it on its own.
      globalMutate("shopify-products");
    } catch (err) {
      console.warn("[tutorial] product scrape request failed:", err?.message);
      noteJobFailure("products", "network");
    } finally {
      refresh();
    }
  }, [markDone, refresh, noteJobFailure]);

  const startPageScan = useCallback(async () => {
    markDone("page_scan");
    const url = signals?.siteUrl;
    if (!url) return noteJobFailure("page", "no_site");
    try {
      // runLandingAudit refreshes the audit list itself, which is what the
      // Landing Page panel and the step-7 card both read.
      await runLandingAudit({ url });
    } catch (err) {
      /**
       * ⚠️ The real reason goes to the console, not to the card. The owner sees
       * a plain "that did not work, try again", but the status and server
       * message here are what separate a dead URL from an out-of-credits
       * account from a scraper timeout.
       */
      console.error("[tutorial] landing audit failed:", err?.status ?? "no status", err?.message, err?.body ?? "");
      noteJobFailure("page", err?.status === 402 ? "billing" : "failed");
    } finally {
      refresh();
    }
  }, [markDone, refresh, signals?.siteUrl, noteJobFailure]);

  /**
   * ⚠️ Products and the page read behave differently when the account already
   * has the thing: the scrape refuses outright when products exist, so "you
   * already have some" is the finished state. The landing page read runs
   * anyway, see isPageAuditFresh.
   */
  const pageAuditIsFresh = isPageAuditFresh(progress?.done?.page_scan, signals);

  /**
   * @returns {"idle"|"running"|"done"|"failed"|"skipped"}
   */
  const statusOf = (job) => {
    const landed = job === "products" ? signals?.hasProducts : pageAuditIsFresh;
    if (landed) return "done";
    if (skipped[job === "products" ? "products" : "page"]) return "skipped";
    if (failed[job]) return "failed";
    if (started[job === "products" ? "products" : "page"]) return "running";
    return "idle";
  };

  return {
    products: statusOf("products"),
    page: statusOf("page"),
    productsError: failed.products || null,
    pageError: failed.page || null,
    hasSite: Boolean(signals?.siteUrl),
    startProductScan,
    startPageScan,
  };
}
