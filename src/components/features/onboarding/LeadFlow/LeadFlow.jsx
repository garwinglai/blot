"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import useNDJSONStream from "@/hooks/useNDJSONStream";
import { useLead } from "@/hooks/onboarding/useLead";
import { EVENT } from "@/lib/onboarding/leadScript";
import { hostOf } from "@/lib/utils/webUrl";
import StartCard from "./StartCard";
import LookingForSite from "./LookingForSite";
import SignupDrawer from "./SignupDrawer";
import ConfirmSiteCard from "./cards/ConfirmSiteCard";
import ConfirmIndustryModal from "../ConfirmIndustryModal";
import Conversation from "./Conversation";
import SignupBackLink from "./SignupBackLink";
import LeadPanel from "../LeadPanel/LeadPanel";
import { LoginModal } from "@/components/features/auth";

/**
 * Pre-signup onboarding: one form, one confirmation, then Blot works.
 *
 * ⚠️ The phase is derived from the row, not held in state. Someone refreshes
 * mid-analysis, or comes back tomorrow from the email, and lands exactly where
 * they were, because `lead.stage` is what decides and the server wrote it. A
 * local step counter would put them back on step one with an analysis they
 * already paid for sitting unreachable in the database.
 *
 * ⚠️ This is where "sign up" lands now: useAuthGate.openSignup points every CTA
 * on the site here, and the account form at /signup is the last step rather
 * than the first.
 *
 * ⚠️ It works signed in too. Someone who creates their account midway through
 * (to connect Meta) comes straight back here to finish, which is why /start is
 * public but deliberately not in middleware's signed-in bounce.
 */
/**
 * @param {Object|null} [initialLead] the lead app/start/page.jsx already read
 *   from the httpOnly cookie on the server. Present so the first paint is the
 *   real screen — the form for a new visitor, the resumed session for a
 *   returning one — instead of a spinner over a round trip.
 */
export default function LeadFlow({ initialLead = null }) {
  const router = useRouter();
  // A deep link someone was bounced off on the way in. It rides through the
  // whole flow so a visitor who arrived wanting a specific page still gets there
  // after signing up, rather than being dropped on /home.
  const params = useSearchParams();
  const next = params.get("next");
  /**
   * ⚠️ The modal opens on `error`, not on `next`, which is the whole reason
   * this is not useAuthGate. That hook opens on `error || next || login=1`,
   * which is right on the landing page and wrong here: signupPath() sends every
   * "Sign up" click to `/start?next=...`, so borrowing the hook would greet
   * everyone who chose sign up with the log in modal.
   *
   * `error` is how a refused Google log-in gets back here — /auth/callback
   * returns to `from` carrying `error=email_not_found`, which is what puts "No
   * account found with that email" and the Sign up link back on screen.
   */
  const authError = params.get("error");
  /**
   * ⚠️ `account_exists` is the one refusal that must not open the modal by
   * itself. Every other error here belongs to someone who was trying to log in,
   * so opening the log-in form finishes their sentence. This one belongs to
   * someone who may have genuinely meant to sign up again — a second business,
   * a work address beside a personal one — and just picked the wrong Google
   * account. Opening a log-in form over that decides for them, so they get the
   * alert instead and both doors stay open.
   */
  const refusedSignup = authError === "account_exists";
  const [loginOpen, setLoginOpen] = useState(Boolean(authError) && !refusedSignup);
  // Which address the log-in form should open on. Set by whichever dead end sent
  // the reader there, so nobody retypes an address we already know is the one.
  const [loginEmail, setLoginEmail] = useState("");
  /**
   * The Google sign-up /auth/callback turned away, held in state rather than
   * read from the URL on every render — the address is stripped from the address
   * bar a tick later and this has to outlive it.
   */
  const [signupRefusal, setSignupRefusal] = useState(() =>
    refusedSignup ? { email: params.get("email") || "" } : null,
  );
  const { lead, loading, startLead, identify, patchLead, refresh } = useLead({ initialLead });
  const analysis = useNDJSONStream("/api/onboarding/analyze");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [existingAccount, setExistingAccount] = useState(null);
  // Someone else already has an account on this domain. Holds what they typed so
  // "keep going" can re-submit it with the override rather than re-asking.
  const [existingWebsite, setExistingWebsite] = useState(null);
  /**
   * ⚠️ Without this, correcting the address bounces to an empty form: answering
   * "no, fix the address" with a different site clears `identity` on the
   * server, and the phase below is derived from `identity` — so the screen
   * would fall back to step one mid-request. Holding the phase at "confirm" for
   * the duration keeps them on the card they're actually interacting with.
   */
  const [correcting, setCorrecting] = useState(false);

  // The address they just typed, for the looking-for-your-site screen. Cleared
  // by nothing: it is only read while `busy`, and the next submit overwrites it.
  const [pendingSite, setPendingSite] = useState(null);

  /**
   * ⚠️ Signing up is a phase of this page, not a navigation to another one.
   * Pushing /signup would unmount this whole tree — the panel, the transcript,
   * the analysis — and paint a different page from scratch, so no animation
   * could cross the remount. Rendering the form in place keeps both columns
   * mounted, so the chat becomes the form and the report becomes the examples.
   *
   * ⚠️ Progress is tracked in two places, neither of which is the route:
   *   1. `lead.stage` goes to "signup" — the durable record on the row, exactly
   *      how every other step in this flow is tracked.
   *   2. `?step=signup` via pushState — a real URL for analytics and a real
   *      history entry, so browser-back returns to the analysis instead of
   *      leaving the flow. pushState rather than router.push because Next would
   *      re-run the route and re-introduce the remount this exists to avoid.
   *
   * /signup survives as its own route for anyone arriving without a lead.
   */
  const [signingUp, setSigningUp] = useState(false);

  const stage = lead?.stage;

  /**
   * ⚠️ An allow-list, not a fallback: listing the stages that come after
   * confirmation makes the guarantee structural, since there is no route into
   * the conversation that skips the visitor saying yes, this is my website. A
   * stage this does not recognise resolves to the confirmation card, the safe
   * screen — asking twice costs a click, and starting a paid analysis of a site
   * nobody confirmed costs money and trust.
   */
  const CONFIRMED_STAGES = ["analyzing", "done", "signup"];
  const derivedPhase = !lead || !lead.identity
    ? "start"
    : CONFIRMED_STAGES.includes(stage) ? "working" : "confirm";
  /**
   * ⚠️ Signing up is a drawer inside the chat column (SignupDrawer), so the
   * report never moves or dims. `signingUp` still drives `?step=signup` and the
   * back button, which is what makes browser-back close the drawer.
   */
  const phase = correcting ? "confirm" : derivedPhase;

  /**
   * ⚠️ The only record that somebody who never typed anything was ever here: it
   * mints their row and cookie at the top of the funnel, so the email they
   * enter a minute later lands on the same row and the journey reads as one
   * person.
   *
   * ⚠️ Fire-and-forget, and it must stay that way: nothing on screen waits for
   * it, nothing branches on the answer, and a failure is swallowed, since
   * measuring the funnel must never stop somebody walking down it.
   *
   * ⚠️ Guarded by a ref, not by `lead`. React Strict Mode runs effects twice in
   * development, and the route is only idempotent for a visitor who already has
   * the cookie — which the second run, firing before the first response has set
   * it, would not. The ref is what stops one page load minting two rows.
   *
   * The `initialLead` check is the server's answer from the httpOnly cookie, so
   * a returning visitor mid-flow never re-arrives. A claimed lead also arrives
   * here as null (app/start/page.jsx withholds it on purpose), which is why the
   * route re-checks the cookie rather than trusting this.
   */
  const arrivedRef = useRef(false);
  useEffect(() => {
    if (initialLead || arrivedRef.current) return;
    arrivedRef.current = true;
    fetch("/api/onboarding/arrive", { method: "POST" }).catch(() => {});
  }, [initialLead]);

  /**
   * ⚠️ The address comes off the URL the moment it's been read. /auth/callback
   * has to send it through the address bar — Google's account chooser is the
   * only place that knew which account was picked, and this page never saw it
   * — but there's no reason for someone's email to survive in their history,
   * in a bookmark, or in whatever they paste to a colleague. `step` stays,
   * since the popstate handler below reads it to reopen the drawer.
   *
   * Not a router.push: that would remount the whole flow and restart the read.
   */
  useEffect(() => {
    if (!signupRefusal) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("email");
    window.history.replaceState(null, "", url);
  }, [signupRefusal]);

  // Browser-back out of the signup step comes back to the report rather than
  // leaving /start, which is what the pushState above bought.
  useEffect(() => {
    const onPop = () => setSigningUp(new URLSearchParams(window.location.search).get("step") === "signup");
    window.addEventListener("popstate", onPop);
    onPop();
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // The stream is started once per session and never by a render. Without the
  // ref a re-render during analysis would fire a second crawl — the one bug in
  // this file that costs money rather than correctness.
  const startedRef = useRef(false);
  useEffect(() => {
    if (phase !== "working" || startedRef.current) return;
    /**
     * ⚠️ A finished lead does not reopen the stream. The route already
     * short-circuits and replays "done" events instead of redoing the work,
     * but the round trip would still leave the checklist empty for a moment
     * before ticking itself back in — indistinguishable from the analysis
     * running twice. progressFromLead reads the answers straight off the row
     * instead, so the panel paints a finished checklist on the first frame.
     */
    if (lead?.stage === "done") { startedRef.current = true; return; }
    startedRef.current = true;
    analysis.start({});
  }, [phase, analysis, lead?.stage]);

  // The row is written by the stream's own route, so SWR's copy is stale the
  // moment the last checkmark lands. Refresh once, when it finishes.
  useEffect(() => {
    if (analysis.status === "done") refresh();
  }, [analysis.status, refresh]);

  // Declared before the handlers that close over it — every exit from this flow
  // lands on the same address, including the failure path in handleStart below.
  const signupHref = next ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  const handleStart = async ({ email, websiteUrl }) => {
    // ⚠️ Held so the interstitial can name their domain: the lead row doesn't
    // exist yet on the first submit, so `lead.websiteUrl` is null for the whole
    // wait, which is exactly the window LookingForSite is on screen for.
    setPendingSite(websiteUrl);
    setBusy(true);
    setError(null);
    setExistingAccount(null);
    setExistingWebsite(null);
    const created = await startLead({ email, websiteUrl });

    // Not an error and not a lead: they already have an account, so the card
    // offers log-in instead of walking them through this again.
    if (created.accountExists) {
      setExistingAccount({ email, provider: created.provider });
      return setBusy(false);
    }

    /**
     * The website belongs to an account already, so this flow stops here. The
     * card offers log-in and a contact form, because the person reading it is
     * either the owner (log in) or someone who believes a stranger claimed their
     * site (talk to us). There is no third door on purpose.
     */
    if (created.websiteHasAccount) {
      setExistingWebsite({ email, websiteUrl });
      return setBusy(false);
    }

    if (created.error) {
      /**
       * ⚠️ A broken lead store must never cost someone their signup. Every
       * "Sign up" on the site lands on this page, so if the row can't be
       * written, the right answer is the plain account form, not an apology.
       *
       * 4xx is different and stays here: a rejected email or a rate limit is
       * about what they typed, and bouncing them to /signup would look like the
       * page ignored them.
       */
      // ⚠️ `fallback=1` is required: /signup turns away anyone with no lead and
      // sends them back here, so without this marker a lead-store outage becomes
      // a redirect loop between the two pages rather than a degraded signup.
      if (created.status >= 500) {
        return router.push(`${signupHref}${signupHref.includes("?") ? "&" : "?"}fallback=1`);
      }
      setError(created.error);
      return setBusy(false);
    }
    /**
     * ⚠️ A resumed lead that already knows the site is not re-identified: the
     * resume lookup is bounded to the same email and the same website, so the
     * stored identity is still about the site they just typed. Re-reading it
     * would spend another Firecrawl page and ten more seconds to learn what's
     * already on the row.
     */
    if (created.resumed && created.lead?.identity) return setBusy(false);

    const identified = await identify();
    if (identified.error) setError(identified.error);
    setBusy(false);
  };

  const handleCorrect = async (websiteUrl) => {
    setBusy(true);
    setCorrecting(true);
    setError(null);
    try {
      // Re-answering step 1 with the same email. The route clears the previous
      // site's identity so the card cannot show the old business beside the new
      // address while the fresh read is in flight.
      const updated = await startLead({ email: lead.email, websiteUrl });
      if (updated.error) return setError(updated.error);

      const identified = await identify();
      if (identified.error) setError(identified.error);
    } finally {
      setBusy(false);
      setCorrecting(false);
    }
  };

  // Confirming is both a stage change and the first line of the conversation, so
  // it is one write. Two would leave a window where the panel is analysing and
  // the transcript is still empty.
  const handleConfirm = async () => {
    setBusy(true);
    await patchLead({
      stage: "analyzing",
      transcript: [...(lead.transcript || []), { t: EVENT.SITE_CONFIRMED }],
    });
    setBusy(false);
  };

  /**
   * ⚠️ Every door out of the flow comes through here — the finish card, the
   * panel's signup wall, and both Connect buttons — since connecting an ad
   * account needs an account to connect it to. One handler puts the industry
   * gate in front of all of them.
   *
   * ⚠️ The gate is skipped once answered: asking again on the second exit would
   * make a policy question feel like a toll booth.
   */
  const [gateOpen, setGateOpen] = useState(false);

  const openSignup = () => {
    setGateOpen(false);
    setSigningUp(true);
    patchLead({ stage: "signup" });
    const url = new URL(window.location.href);
    url.searchParams.set("step", "signup");
    window.history.pushState({}, "", url);
  };

  /**
   * ⚠️ The log-in form opens over the report, never navigated to: a reader
   * who's proven they already have an account is the last one who should lose
   * the analysis they came for while finding their way back to it.
   */
  const openLogin = (email) => {
    setLoginEmail(email || "");
    setLoginOpen(true);
  };

  const leaveSignup = () => {
    setSigningUp(false);
    // Closing the drawer is the dismissal. Re-raising the refusal on the next
    // open would be arguing with someone who has already read it once.
    setSignupRefusal(null);
    // Back to where the report left off. `done` is the resting stage once the
    // analysis has landed; anything earlier is still mid-flight and keeps its own.
    if (lead?.stage === "signup") patchLead({ stage: lead?.audit || lead?.brand ? "done" : "analyzing" });
    const url = new URL(window.location.href);
    url.searchParams.delete("step");
    window.history.pushState({}, "", url);
  };

  const handleFinishSignup = () => {
    if (lead?.industry) return openSignup();
    setGateOpen(true);
  };

  const handleIndustryConfirmed = async (industry) => {
    setBusy(true);
    await patchLead({ industry });
    setBusy(false);
    openSignup();
  };

  /**
   * ⚠️ Should never render on /start: the route reads the cookie on the server
   * and hands the answer down, so SWR starts populated and `loading` is false
   * on the first frame. The branch survives for the case the server read threw
   * and sent nothing, and because a component that assumes a prop is always
   * present breaks silently the day someone renders it somewhere else.
   */
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-sand">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-plum border-t-transparent" />
      </div>
    );
  }

  // ⚠️ 2/3 report, 1/3 conversation: the panel is what the visitor came for and
  // holds a full brand kit and a page report, while the chat is a series of
  // short lines and one card at a time.
  // ⚠️ "signup" renders the same two columns, a change of what's in them rather
  // than a different screen, which is why the transition can be animated.
  // Falling through to the centered card here would drop the visitor back on
  // step one.
  if (phase === "working") {
    return (
      <div className="grid h-full grid-cols-1 bg-sand lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <motion.div
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
          /* ⚠️ Always the report: signing up is a dialog over this column, so the
             analysis never leaves the screen at the moment it's being asked for. */
          className="min-h-0 bg-paper"
        >
          <LeadPanel
            lead={lead}
            patchLead={patchLead}
            progress={analysis.progress}
            streaming={analysis.status === "streaming"}
            onUnlock={handleFinishSignup}
          />
        </motion.div>

        {/* ⚠️ `relative` and `lg:overflow-hidden` are what make the drawer a
            chat-column thing. The drawer is `lg:absolute inset-0`, so this is
            the box it measures itself against, and the clip keeps its travel
            inside the column instead of painting over the report on the way
            up. Below `lg` it goes `fixed` and owns the viewport, which is why
            the clip is breakpoint-scoped. */}
        <div className="relative flex min-h-0 flex-col lg:overflow-hidden">
          <AnimatePresence mode="wait">
              <motion.div
                key="conversation"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-silver/25 px-6 py-8 lg:border-l lg:border-t-0"
              >
                <div className="mx-auto flex w-full max-w-xl flex-col lg:max-w-none">
                  {/* ⚠️ `self-start` is load-bearing, not tidiness: this is a
                      flex column, so children stretch to full width by default,
                      and `w-auto` doesn't beat `align-self: stretch` (it just
                      means "auto", which stretch then overrides). Without it,
                      `h-6` pins the height and the wordmark renders as a
                      full-width 24px-tall smear. */}
                  <Image
                    src="/logo/wordmark-secondary.png"
                    alt="Blot"
                    width={110}
                    height={34}
                    className="h-6 w-auto shrink-0 self-start"
                  />
                  <p className="mt-1 text-xs text-slate">{hostOf(lead?.websiteUrl)}</p>
                  {/* No composer, deliberately: the visitor answers with cards and
                      never types, which is what keeps a model endpoint off a public
                      page. */}
                  <div className="mt-6">
                    <Conversation
                      lead={lead}
                      patchLead={patchLead}
                      onFinishSignup={handleFinishSignup}
                    />
                  </div>
                </div>
              </motion.div>
          </AnimatePresence>

          {/* ⚠️ Inside the column, not beside it: the account form arrives where
              the visitor has been answering all along, and the report it's
              asked in exchange for never dims or moves. */}
          <SignupDrawer
            open={signingUp}
            onClose={leaveSignup}
            email={lead?.email}
            hasAnalysis={Boolean(lead?.audit || lead?.brand)}
            next={next}
            existingAccount={signupRefusal}
            onLogin={openLogin}
          />
        </div>

        {/**
          * ⚠️ A second mount, not a duplicate: the drawer has its own dead ends
          * here — an address already taken, a refused Google sign-up — and both
          * have to answer on the working screen. Only one of the two returns
          * ever renders, so only one is ever mounted.
          *
          * ⚠️ Beside the columns, not inside the chat one, the opposite of the
          * drawer above: a modal is a dialog over the whole workspace, and the
          * chat column is `lg:overflow-hidden`, so it goes where
          * ConfirmIndustryModal already goes.
          */}
        <LoginModal
          isOpen={loginOpen}
          onClose={() => setLoginOpen(false)}
          authError={authError}
          next={next}
          initialEmail={loginEmail}
        />

        {/* ⚠️ The industry gate is still a dialog over the whole workspace: it's
            the single question that must be right before anything runs (it
            declares Meta's special ad categories), so unlike signing up it
            genuinely wants the rest of the screen to stop. It opens first; the
            drawer is what it gates. */}
        <ConfirmIndustryModal
          open={gateOpen}
          initialIndustry={lead?.brand?.analysis?.industry || ""}
          onConfirm={handleIndustryConfirmed}
          onClose={() => setGateOpen(false)}
          busy={busy}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto bg-sand px-6 py-10">
      {/**
        * ⚠️ The same modal the rest of the site uses, not a copy: e-mail log-in
        * answers "No account found with that email", Google is sent with
        * mode=login so /auth/callback rolls back an account it would otherwise
        * have silently created, and both dead ends print the same Sign up link.
        * A second log-in form here is how those behaviours drift apart.
        *
        * ⚠️ Mounted only in this return, deliberately: the link that opens it is
        * on StartCard, so the reader is in "start" or "confirm" both when they
        * leave for Google and when the refusal brings them back. The "working"
        * screen above has no way to reach this modal.
        */}
      <LoginModal
        isOpen={loginOpen}
        onClose={() => {
          setLoginOpen(false);
          // Drop the bounce context so a refresh does not reopen the modal with
          // an error the reader has already read and dismissed. Same reasoning
          // as useAuthGate.close, and the lead cookie carries their place.
          if (authError) window.history.replaceState(null, "", window.location.pathname);
        }}
        authError={authError}
        next={next}
        initialEmail={loginEmail}
      />
      <AnimatePresence mode="wait">
        <motion.div
          key={phase === "start" && busy ? "looking" : phase}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
          className="w-full max-w-md"
        >
          {/* ⚠️ The interstitial gets its own AnimatePresence key, which is why
              the `key` below is not just `phase`: identify runs for about ten
              seconds while the phase is still "start", so keying on phase alone
              would leave the filled-in form on screen with a spinner in its
              button and nothing else moving. On failure `busy` goes false and
              the form comes back with every value still in it. */}
          {phase === "start" && busy ? (
            <LookingForSite host={hostOf(pendingSite || lead?.websiteUrl)} />
          ) : phase === "start" ? (
            <StartCard
              onSubmit={handleStart}
              busy={busy}
              error={error}
              // Prefilled so a half-finished session, or a bounce back here,
              // never shows someone an empty form where their answers were.
              initialEmail={lead?.email}
              initialSite={lead?.websiteUrl}
              existingAccount={existingAccount}
              existingWebsite={existingWebsite}
              onLogin={() => setLoginOpen(true)}
            />
          ) : (
            <>
              <p className="mb-4 text-[15px] leading-relaxed text-ink">
                Here is what I found at {hostOf(lead.websiteUrl)}.
              </p>
              <ConfirmSiteCard
                identity={lead.identity}
                websiteUrl={lead.websiteUrl}
                onConfirm={handleConfirm}
                onCorrect={handleCorrect}
                busy={busy}
              />
              {error && <p className="mt-4 text-sm text-apricot">{error}</p>}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
