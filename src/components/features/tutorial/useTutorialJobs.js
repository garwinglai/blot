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
 * ⚠️ THE STEP IS MARKED DONE ON THE CLICK, NOT ON THE RESULT. Both of these take
 * a minute or more, and the whole design is that the conversation carries on
 * while they run. Waiting for the answer would put a spinner in front of step
 * two and undo the point.
 *
 * ⚠️ DONE IS DERIVED FROM THE DATA, NOT FROM THE PROMISE. `hasProducts` and
 * `hasFullAudit` come off the account, so a reload mid-flight still resolves
 * correctly: the serverless function keeps running and writes its rows whether
 * or not a browser is still holding the request. A promise-shaped answer would
 * have gone with the tab.
 *
 * ⚠️ NEITHER IS EVER RETRIED AUTOMATICALLY. Both cost real money (four Firecrawl
 * pages, or a scrape plus a vision call), and a retry loop on a site that always
 * fails would spend an account's balance on a step nobody is waiting for.
 */
export function useTutorialJobs() {
  /**
   * ⚠️ FAILURES LIVE IN THE CONTEXT, NOT IN THIS HOOK. Two components call this —
   * the step card in the transcript and the jobs row above the composer — so
   * local state here gave each of them its OWN copy: the card would say "that
   * did not work" while the row beside the composer span forever. Running and
   * done are both answerable from the account, so this is the only piece of job
   * state that needs holding at all.
   */
  const { progress, signals, markDone, skipStep, refresh, jobFailures, noteJobFailure } = useTutorial();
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
    markDone("site_scan");
    try {
      const res = await fetch("/api/tutorial/scrape-products", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      // See productScrapeOutcome for why a zero count is usually a success.
      const outcome = productScrapeOutcome(res.ok, body);

      /**
       * ⚠️ "FOUND NOTHING" IS NOT AN ERROR AND MUST NOT BE LOGGED AS ONE. Plenty
       * of real sites have no catalogue anything can read — nintendo.com answers
       * no storefront API and links no crawlable product — and that is a correct
       * answer, not a fault. Writing it to console.error put a red Console Error
       * in front of the owner in dev for an outcome the walkthrough already
       * explains in prose and has a next move for.
       *
       * ⚠️ A REQUEST THAT ACTUALLY FAILED STILL LEAVES A TRACE, because the owner
       * is shown "that did not work" and cannot report a status they never saw.
       * It warns rather than errors: this path is HANDLED — the state is
       * recorded, the card explains it, the step offers a skip — and dressing a
       * handled branch as an uncaught error is what made an ordinary empty
       * catalogue look like a crash in the first place.
       */
      if (outcome === "failed") {
        console.warn("[tutorial] product scrape did not run:", res.status, body);
      }
      /**
       * ⚠️ BOTH NON-OK OUTCOMES STILL RECORD, and `empty` especially. It is what
       * moves the products step off "still working on it" and onto the add-one-by
       * -hand instructions; without it that step waits forever on a scrape that
       * already answered. See `scrapeRunning` in TutorialStepBlock.
       */
      if (outcome !== "ok") noteJobFailure("products", outcome === "empty" ? "empty" : body.error || "failed");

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
       * ⚠️ THE REAL REASON GOES TO THE CONSOLE, NOT TO THE CARD. The owner sees
       * "that did not work, try again from the panel", which is the right thing
       * to tell somebody who cannot act on an HTTP status — but it also meant a
       * failed read left NO trace of why anywhere, so the only report anybody
       * could make was "page analysis failed". The status and the server's own
       * message are what separate a dead URL from an out-of-credits account from
       * a scraper timeout.
       */
      console.error("[tutorial] landing audit failed:", err?.status ?? "no status", err?.message, err?.body ?? "");
      noteJobFailure("page", err?.status === 402 ? "billing" : "failed");
    } finally {
      refresh();
    }
  }, [markDone, refresh, signals?.siteUrl, noteJobFailure]);

  /**
   * ⚠️ PRODUCTS KEEP THE EXISTENCE RULE AND THE PAGE READ DOES NOT, because the
   * two jobs behave differently when the account already has the thing. The
   * scrape refuses outright when products exist, so there "you already have
   * some" IS the finished state and nothing is running behind it. The landing
   * page read runs anyway — see isPageAuditFresh for what that cost.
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
    skipStep,
  };
}
