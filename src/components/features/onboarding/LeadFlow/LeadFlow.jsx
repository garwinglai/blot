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
 * ⚠️ THE PHASE IS DERIVED FROM THE ROW, NOT HELD IN STATE. Someone refreshes
 * mid-analysis, or comes back tomorrow from the email, and lands exactly where
 * they were — because `lead.stage` is what decides, and the server wrote it. A
 * local step counter would put them back on step one with an analysis they
 * already paid for sitting unreachable in the database.
 *
 * ⚠️ THIS IS WHERE "SIGN UP" LANDS NOW. useAuthGate.openSignup points every CTA
 * on the site here, and the account form at /signup is the LAST step rather than
 * the first. Reverting that one line in useAuthGate takes the whole project out
 * of the path without touching anything else.
 *
 * ⚠️ IT WORKS SIGNED IN TOO. Someone who creates their account midway through
 * (to connect Meta) comes straight back here to finish, which is why /start is
 * public but deliberately NOT in middleware's signed-in bounce.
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
   * ⚠️ THE MODAL OPENS ON `error`, NOT ON `next`, AND THAT DISTINCTION IS THE
   * WHOLE REASON THIS IS NOT useAuthGate. That hook opens on `error || next ||
   * login=1`, which is right on the landing page and wrong here: signupPath()
   * sends every "Sign up" click to `/start?next=...`, so borrowing the hook
   * would greet everyone who chose SIGN UP with the LOG IN modal.
   *
   * `error` is how a refused Google log-in gets back here — /auth/callback
   * returns to `from` carrying `error=email_not_found`, which is what puts "No
   * account found with that email" and the Sign up link back on screen.
   */
  const authError = params.get("error");
  /**
   * ⚠️ `account_exists` IS THE ONE REFUSAL THAT MUST NOT OPEN THE MODAL BY
   * ITSELF, and the exception is the point of the whole guard. Every other error
   * here belongs to someone who was definitely trying to log in, so opening the
   * log-in form is finishing their sentence. This one belongs to someone who was
   * definitely trying to SIGN UP and may have meant it — a second business, a
   * work address beside a personal one — and simply picked the wrong Google
   * account out of the chooser. Opening a log-in form over that decides for
   * them. They get the alert, and both doors stay open.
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
   * ⚠️ WITHOUT THIS, CORRECTING THE ADDRESS BOUNCED TO AN EMPTY FORM. Answering
   * "no, fix the address" with a DIFFERENT site makes the server clear `identity`
   * — correctly, since the old read is about someone else's business — and the
   * phase below is derived from `identity`, so the whole screen fell back to
   * step one mid-request. The visitor watched their confirmation card vanish,
   * saw a blank email and website field, and read "Looking for your site" over a
   * form that appeared to have nothing in it.
   *
   * Holding the phase at "confirm" for the duration keeps them on the card they
   * are actually interacting with, with its own loading state.
   */
  const [correcting, setCorrecting] = useState(false);

  // The address they just typed, for the looking-for-your-site screen. Cleared
  // by nothing: it is only read while `busy`, and the next submit overwrites it.
  const [pendingSite, setPendingSite] = useState(null);

  /**
   * ⚠️ SIGNING UP IS A PHASE OF THIS PAGE, NOT A NAVIGATION TO ANOTHER ONE.
   *
   * Pushing /signup unmounts this whole tree — the panel, the transcript, the
   * analysis — and paints a different page from scratch. That is the blink: no
   * animation can cross a remount, because there is nothing left on either side
   * of it to animate. Rendering the form in place keeps both columns mounted, so
   * the chat can become the form and the report can become the examples.
   *
   * ⚠️ PROGRESS IS STILL TRACKED, IN TWO PLACES, AND NEITHER IS THE ROUTE.
   *   1. `lead.stage` goes to "signup" — the durable record, on the row, exactly
   *      how every other step in this flow is tracked. Queryable later.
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
   * ⚠️ THE SPLIT VIEW IS AN ALLOW-LIST, NOT A FALLBACK, AND THAT IS THE FIX FOR
   * "IT FLASHED THE CHAT THEN BOUNCED BACK TO IS THIS YOUR WEBSITE".
   *
   * This used to read "anything that is not confirm_site means we are working",
   * which is true for a first run and wrong for a resumed one. Re-entering the
   * same email and site resumes the previous row — and that row is at stage
   * `done`, with an identity already on it. The old rule sent it straight to the
   * split view, then `identify` reset the stage to `confirm_site` a moment later
   * and threw the visitor back to the confirmation card.
   *
   * Listing the stages that come AFTER confirmation makes the guarantee
   * structural: there is no route into the conversation that does not pass
   * through the visitor saying yes, this is my website. A stage this does not
   * recognise resolves to the confirmation card, which is the safe screen —
   * asking twice costs a click, and starting a paid analysis of a site nobody
   * confirmed costs money and trust.
   */
  const CONFIRMED_STAGES = ["analyzing", "done", "signup"];
  const derivedPhase = !lead || !lead.identity
    ? "start"
    : CONFIRMED_STAGES.includes(stage) ? "working" : "confirm";
  /**
   * ⚠️ SIGNING UP IS NO LONGER A PHASE OF THIS SCREEN. It used to swap both
   * columns for a signup page — an in-place swap rather than a navigation, but
   * visually indistinguishable from leaving, which hid the analysis behind the
   * form asking them to pay for it. It is a drawer inside the chat column now
   * (see SignupDrawer), so the report neither moves nor dims. The `signingUp`
   * flag survives because it still drives `?step=signup` and the back button,
   * which is what makes browser-back close the drawer.
   */
  const phase = correcting ? "confirm" : derivedPhase;

  /**
   * ⚠️ THIS IS THE ONLY RECORD THAT SOMEBODY WHO NEVER TYPED ANYTHING WAS EVER
   * HERE. It mints their row and their cookie at the top of the funnel, so the
   * email they enter a minute later lands on the SAME row and the whole journey
   * reads as one person. Without it the people who look at the form and leave —
   * the largest group in onboarding — leave no trace at all.
   *
   * ⚠️ FIRE-AND-FORGET, AND IT MUST STAY THAT WAY. Nothing on screen waits for
   * it, nothing branches on the answer, and a failure is swallowed: measuring
   * the funnel must never be able to stop somebody walking down it.
   *
   * ⚠️ GUARDED BY A REF, NOT BY `lead`. React Strict Mode runs effects twice in
   * development, and the route is only idempotent for a visitor who already has
   * the cookie — which the second run, firing before the first response has set
   * it, would not. The ref is what stops one page load minting two rows.
   *
   * The `initialLead` check is the server's answer from the httpOnly cookie, so
   * a returning visitor mid-flow never re-arrives. A CLAIMED lead also arrives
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
   * ⚠️ THE ADDRESS COMES OFF THE URL THE MOMENT IT HAS BEEN READ. /auth/callback
   * has to send it through the address bar — Google's account chooser is the
   * only place that knew which account was picked, and this page never saw it —
   * but there is no reason for someone's email to survive in their history, in
   * a bookmark, or in whatever they paste to a colleague. `step` stays, because
   * the popstate handler below reads it to reopen the drawer.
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
     * ⚠️ A FINISHED LEAD DOES NOT REOPEN THE STREAM. The route already refuses
     * to redo the work — it short-circuits and replays "done" events — but the
     * request still cost a round trip during which the checklist sat empty and
     * then ticked itself in again. To the person reloading, a replayed
     * narration is indistinguishable from the analysis running twice.
     *
     * The answers are on the row. progressFromLead reads them, and the panel
     * paints a finished checklist on the first frame.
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
    // ⚠️ HELD SO THE INTERSTITIAL CAN NAME THEIR DOMAIN. The lead row does not
    // exist yet on the first submit, so `lead.websiteUrl` is null for the whole
    // wait — which is exactly the window LookingForSite is on screen for.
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
       * ⚠️ A BROKEN LEAD STORE MUST NEVER COST SOMEONE THEIR SIGNUP.
       *
       * Every "Sign up" on the site now lands on this page, so this form sits
       * directly in front of the only thing that actually matters commercially.
       * If the row cannot be written — the migration is not applied, the
       * database is having a moment, whatever — the onboarding-first experience
       * is simply unavailable, and the right answer is to hand the visitor the
       * plain account form rather than a sentence apologising at them.
       *
       * 4xx is different and stays here: a rejected email or a rate limit is
       * about what they typed, and bouncing them to /signup would look like the
       * page ignored them.
       */
      // ⚠️ `fallback=1` IS REQUIRED NOW. /signup turns away anyone with no lead
      // and sends them back here, so without this marker a lead-store outage is
      // a redirect loop between the two pages rather than a degraded signup.
      if (created.status >= 500) {
        return router.push(`${signupHref}${signupHref.includes("?") ? "&" : "?"}fallback=1`);
      }
      setError(created.error);
      return setBusy(false);
    }
    /**
     * ⚠️ A RESUMED LEAD THAT ALREADY KNOWS THE SITE IS NOT RE-IDENTIFIED. The
     * resume lookup is bounded to the same email AND the same website, so the
     * stored identity is still about the site they just typed. Re-reading it
     * spends another Firecrawl page and ten more seconds to learn what is
     * already on the row — and it was the second half of the flash above,
     * because it rewound the stage to `confirm_site` for a lead that had long
     * since passed it.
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
   * ⚠️ EVERY DOOR OUT OF THE FLOW COMES THROUGH HERE — the finish card, the
   * panel's signup wall, and both Connect buttons, because connecting an ad
   * account needs an account to connect it to. One handler, so the industry gate
   * sits in front of all four rather than in front of whichever ones someone
   * remembered to cover.
   *
   * ⚠️ THE GATE IS SKIPPED ONCE ANSWERED. Asking again on the second exit would
   * make a policy question feel like a toll booth, and someone who has answered
   * it once has confirmed it for the account they are about to create.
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
   * ⚠️ THE LOG-IN FORM OPENS OVER THE REPORT, IT IS NEVER NAVIGATED TO. Both
   * dead ends in the drawer used to hand the reader a link to the landing page,
   * which threw away the analysis they had spent twenty minutes on to show them
   * a password field. The one reader who has PROVED they are already a customer
   * is the last one who should be made to find their way back.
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
   * ⚠️ THIS SHOULD NEVER RENDER ON /start ANY MORE, AND IT IS KEPT ANYWAY. The
   * route reads the cookie on the server and hands the answer down, so SWR
   * starts populated and `loading` is false on the first frame — which is what
   * turned "click Start for free, watch a spinner" into "click, see the form".
   * The branch survives for the case the server read threw and sent nothing, and
   * because a component that assumes a prop is always present breaks silently
   * the day someone renders it somewhere else.
   */
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-sand">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-plum border-t-transparent" />
      </div>
    );
  }

  // ⚠️ 2/3 REPORT, 1/3 CONVERSATION. The panel is what the visitor came for and
  // it holds a full brand kit and a page report; the chat is a series of short
  // lines and one card at a time. An even split gave the report half the room it
  // needed and left the conversation column mostly empty.
  // ⚠️ "signup" RENDERS THE SAME TWO COLUMNS. It is a change of what is IN them,
  // not a different screen — that is the whole reason the transition can be
  // animated. Falling through to the centered card here would drop the visitor
  // back on step one.
  if (phase === "working") {
    return (
      <div className="grid h-full grid-cols-1 bg-sand lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <motion.div
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
          /* ⚠️ ALWAYS THE REPORT NOW. This column used to cross-fade to /signup's
             proof wall while the visitor created an account, which meant the
             analysis they were signing up FOR left the screen at the moment they
             were asked to pay for it. Signing up is a dialog over this. */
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

        {/* ⚠️ `relative` AND `lg:overflow-hidden` ARE WHAT MAKE THE DRAWER A
            CHAT-COLUMN THING. The drawer is `lg:absolute inset-0`, so this is
            the box it measures itself against, and the clip is what keeps its
            travel inside the column instead of painting over the report on the
            way up. Below `lg` it goes `fixed` and owns the viewport, which is
            why the clip is breakpoint-scoped. */}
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
                  {/* ⚠️ `self-start` IS LOAD-BEARING, NOT TIDINESS. This is a
                      flex COLUMN, so its children stretch to the full width by
                      default — and `w-auto` does not beat `align-self: stretch`,
                      it just means "auto", which stretch then overrides. With
                      `h-6` pinning the height, the wordmark rendered as a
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
                      page. See docs/ONBOARDING-FIRST-PLAN.md §3. */}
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

          {/* ⚠️ INSIDE THE COLUMN, NOT BESIDE IT. Being a child of the chat
              column is the whole design: the account form arrives where the
              visitor has been answering all along, and the report it is asked in
              exchange for never dims or moves. */}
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
          * ⚠️ THE SECOND MOUNT, AND IT IS NOT A DUPLICATE. This modal used to
          * live only in the centered return below, on the reasoning that the
          * link which opens it is on StartCard and the working screen has no way
          * to reach it. That stopped being true the moment the drawer grew two
          * dead ends of its own: an address that is already taken, and a Google
          * sign-up /auth/callback turned away. Both happen HERE, on the working
          * screen, and both have to answer where they were asked. Only one of
          * the two returns ever renders, so only one is ever mounted.
          *
          * ⚠️ BESIDE THE COLUMNS, NOT INSIDE THE CHAT ONE, WHICH IS THE OPPOSITE
          * OF THE DRAWER ABOVE. The drawer belongs to the chat column on
          * purpose; a modal is a dialog over the whole workspace and the chat
          * column is `lg:overflow-hidden`, so it goes where ConfirmIndustryModal
          * already goes rather than inside a box built to clip its contents.
          */}
        <LoginModal
          isOpen={loginOpen}
          onClose={() => setLoginOpen(false)}
          authError={authError}
          next={next}
          initialEmail={loginEmail}
        />

        {/* ⚠️ THE INDUSTRY GATE IS STILL A DIALOG OVER THE WHOLE WORKSPACE, and
            it should stay one. It is the single question that must be right
            before anything runs (it declares Meta's special ad categories), so
            unlike signing up it genuinely does want the rest of the screen to
            stop. It opens first; the drawer is what it gates. */}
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
        * ⚠️ THE SAME MODAL THE REST OF THE SITE USES, NOT A COPY. Everything the
        * reader needs here already lives in it: e-mail log-in answers "No account
        * found with that email", Google is sent with mode=login so /auth/callback
        * rolls back an account it would otherwise have silently created, and both
        * dead ends print the same Sign up link underneath. A second log-in form
        * on this page is how those three behaviours drift apart.
        *
        * ⚠️ MOUNTED ONLY IN THIS RETURN, DELIBERATELY. The link that opens it is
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
          {/* ⚠️ THE INTERSTITIAL IS ITS OWN AnimatePresence KEY, WHICH IS WHY
              THE `key` BELOW IS NOT JUST `phase`. Identify runs for about ten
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
