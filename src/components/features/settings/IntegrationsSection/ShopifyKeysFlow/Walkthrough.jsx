"use client";

// ⚠️ DEEP IMPORT, NOT THE BARREL. `@/services/integrations/shopify` re-exports
// oauth.js, which imports node's `crypto` — pulling that into a client bundle
// breaks the build. tokenGrant.js has no imports at all, so it is safe here and
// keeps the scopes shown to the merchant identical to the ones the server checks.
import { REQUIRED_SCOPES } from "@/services/integrations/shopify/tokenGrant";
import ScopeChip from "./ScopeChip";

/**
 * ⚠️ ONE CHIP, COMMA-SEPARATED, BECAUSE THAT IS THE SHAPE OF THE FIELD. Shopify's
 * Scopes box says "Enter scopes as a comma-separated list" — it is one textarea,
 * not two. Two chips meant two copies, two pastes, and a comma typed by hand
 * between them. One chip is one paste that is right by construction.
 */
const SCOPES_VALUE = REQUIRED_SCOPES.join(",");

/**
 * We start them in their OWN SHOPIFY ADMIN, not on a developer site.
 *
 * ⚠️ THIS IS NOT JUST FRIENDLIER, IT PREVENTS THE MOST LIKELY FAILURE. The
 * client-credentials grant only works when the app and the store are in the SAME
 * Shopify organization; an app built anywhere else returns `shop_not_permitted`.
 * Entering through Settings > Apps > Develop apps > "Build apps in Dev Dashboard"
 * lands them in the organization that owns the store they are standing in, so the
 * org matches by construction rather than by luck.
 *
 * ⚠️ AND IT ANSWERS "DO I EVEN HAVE ONE OF THOSE?". Merchants do have Dev
 * Dashboard access — a store login is enough, no Partner account — but almost
 * none of them know that, and a link to a site called dev.shopify.com reads like
 * it is meant for somebody else. Their own admin does not.
 *
 * The destination is still `dev.shopify.com/dashboard`. Do not "fix" that to
 * `shopify.dev/dashboard`, which is a hard 404 — the hostnames are anagrams and
 * the wrong one looks right. Verified 2026-09-03.
 *
 * ⚠️ COLLABORATORS CANNOT DO THIS AT ALL. Collaborator accounts have no Dev
 * Dashboard access, so an agency cannot set this up on a client's behalf. That is
 * why the intro says store owner.
 */
const SHOPIFY_ADMIN_APPS = "https://admin.shopify.com/settings/apps";

/**
 * Where step 5 sends them back to.
 *
 * ⚠️ `dev.shopify.com`, NOT `shopify.dev/dashboard` — the latter is a hard 404.
 * The hostnames are anagrams and both are real Shopify properties, which is
 * exactly why the wrong one looks right. Verified 2026-09-03.
 *
 * ⚠️ IT IS A BUTTON BECAUSE INSTALLING MOVED THEM. Step 4 ends in the merchant's
 * Shopify admin, and step 5 needs the Dev Dashboard, so "go back" is a real
 * navigation with nothing on screen to click. Telling somebody to go somewhere
 * and not taking them there is where a five-minute task becomes a support email.
 */
const DEV_DASHBOARD = "https://dev.shopify.com/dashboard";

/**
 * The five steps, in Shopify's own words.
 *
 * ⚠️ EVERY LINE NAMES THE THING IT IS CLICKING. The button in Shopify says
 * "Create app", so this says "Click Create app" — not "create an application".
 * Somebody is reading this with Shopify open in another tab, matching words on
 * screen. Paraphrasing costs them the match.
 *
 * ⚠️ SHORT SENTENCES, BUT NOT ONE PER LINE — THAT TRADE IS DELIBERATE. The first
 * version put every instruction on its own row, which read beautifully and ran
 * ~590px tall, so the list scrolled and step 5 was permanently cut in half.
 * Grouping each step's actions into one wrapping paragraph keeps the sentences
 * just as short while removing roughly a third of the height, which is what lets
 * the whole thing fit without scrolling. Do not re-break these onto separate
 * lines without re-measuring the column.
 *
 * ⚠️ ALL FIVE STAY ON SCREEN. A wizard would be tidier and worse: they are
 * tabbing back and forth to Shopify, and a step they cannot re-read is a step
 * they have to guess at.
 *
 * ⚠️ THE STEPS ARE SHOPIFY'S, SO THEY GO STALE WHEN SHOPIFY MOVES A BUTTON.
 * Legacy admin custom apps (Settings > Apps > Develop apps) died on 2026-01-01
 * and this replaced them. If somebody reports a step that does not match, check
 * the Dev Dashboard docs before assuming they are lost.
 */
export default function Walkthrough() {
  return (
    <ol className="space-y-5">
      <Step n={1} title="Open apps in your Shopify admin">
        <LinkButton href={SHOPIFY_ADMIN_APPS}>Open Shopify admin</LinkButton>
        <Line>Click Develop apps, then Build apps in Dev Dashboard.</Line>
      </Step>

      <Step n={2} title="Create an app">
        <Line>Click Create app. Choose Start from Dev Dashboard. Name it Blot.</Line>
      </Step>

      {/*
        ⚠️ NAME THE BOX, NOT JUST THE TAB. This used to say "In the Versions tab,
        add both" and stopped there — the Versions page also holds App URL,
        Preferences URL, Webhooks API version, Optional scopes, redirect URLs, POS
        and App proxy, so "add both" left somebody staring at eight fields with no
        idea which one. It is Scopes, under API access. Verified against the real
        dashboard, not the docs.
      */}
      <Step n={3} title="Add two permissions">
        <Line>Scroll down to API access.</Line>
        <Line>Paste this into the Scopes box:</Line>
        <div className="py-1">
          <ScopeChip value={SCOPES_VALUE} />
        </div>
        {/*
          ⚠️ RELEASING TAKES TWO CLICKS AND THE SECOND ONE IS A DIALOG. The button
          opens a confirm step with its own Release button plus optional name and
          message fields. Somebody who clicks once, sees a form, and does not
          realise the form is the same action will sit there deciding what to call
          a version — or back out believing they did it wrong.
        */}
        <Line>Click Release, then Release again. Naming and message are optional.</Line>
      </Step>

      {/*
        ⚠️ SHOPIFY'S DOCS ARE WRONG ABOUT THIS STEP IN TWO SEPARATE WAYS, AND BOTH
        WERE SHIPPED HERE BEFORE A REAL DASHBOARD WAS LOOKED AT.
          1. They say "select Home in the left-panel". There is no Home. The nav
             reads app name, then Monitoring, Logs, Versions, App settings, and
             the app's own name is what opens the Overview page.
          2. They say "Scroll down and select Install app". No scrolling: it is a
             button in the Installs card at the top right of Overview.
        Trust the dashboard over the docs — this was the third doc error in five
        steps.

        ⚠️ INSTALLING LOOKS LIKE IT FAILED, AND WE DELIBERATELY SAY NOTHING.
        Shopify embeds the app in the merchant's admin the moment it installs, and
        the App URL is still Shopify's own placeholder, so they land on a page
        reading "Example Domain — This domain is for use in documentation
        examples". Nothing is wrong: Blot has no embedded UI and needs none. A
        reassurance line lived here and was cut as noise — owner's call, made
        after walking the flow. Put it back if support questions start arriving.
      */}
      <Step n={4} title="Install it on your store">
        <Line>In the left panel, click the app name.</Line>
        <Line>Click Install app. Select your store.</Line>
      </Step>

      {/*
        ⚠️ "App settings", NOT "Settings" — that is what the sidebar actually says.
        The docs call it Settings, which is close enough to look right and wrong
        enough to cost somebody a minute of scanning.
      */}
      {/*
        ⚠️ "GO BACK" IS A REAL NAVIGATION STEP, NOT FILLER. Installing hands the
        merchant off to their Shopify ADMIN, and App settings lives in the DEV
        DASHBOARD they just left. Without this line, step 5 asks them to find a
        sidebar item that is not on the screen they are looking at, which is the
        same dead end that "Home" was.
      */}
      <Step n={5} title="Copy both keys">
        <LinkButton href={DEV_DASHBOARD}>Open Dev Dashboard</LinkButton>
        <Line>Click your app name.</Line>
        <Line>In the left panel, click App settings.</Line>
        <Line>Copy the Client ID and Client secret.</Line>
      </Step>
    </ol>
  );
}

/**
 * ⚠️ THE HIERARCHY IS CARRIED BY SIZE AND SPACE, NOT BY COLOUR. Everything here
 * used to be `text-sm`, separated only by font-weight and two greys a few percent
 * apart, which reads as one undifferentiated wall. Colour alone is the weakest
 * signal available and the first one lost to a dim screen or tired eyes.
 *
 * The scale now steps properly: 15px semibold title over 14px body, tight inside
 * a step (space-y-1) and generous between them (space-y-5 on the list). Grouping
 * is what makes five steps scannable — proximity says "these lines belong to that
 * heading" far more clearly than a weight change ever did.
 */
function Step({ n, title, children }) {
  return (
    <li className="flex gap-3">
      {/*
        A quiet ordinal, not a button. It marks position and then gets out of the
        way, so `font-medium` rather than semibold and a soft plum tint.
      */}
      <span className="flex-shrink-0 mt-px w-6 h-6 rounded-full bg-plum/15 text-plum text-xs font-medium flex items-center justify-center tabular-nums">
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[15px] font-semibold text-ink leading-snug">{title}</p>
        {children}
      </div>
    </li>
  );
}

/**
 * One instruction.
 *
 * ⚠️ `text-ink/75`, NOT `text-slate`, AND THAT IS A READABILITY FIX NOT A TASTE
 * ONE. `slate` is the secondary-text token and measures 5.42 against light paper
 * versus 6.5 against dark — which is exactly why light mode was the theme people
 * said they could not read. These lines are not secondary: they are the entire
 * job of this modal, read once, while looking back and forth at another tab.
 * Against the raised surface `ink/75` measures ~7:1 in both themes and still
 * sits visibly below the full-strength `ink` of the step titles, so the
 * hierarchy survives.
 */
function Line({ children }) {
  return <p className="text-sm text-ink/75 leading-relaxed">{children}</p>;
}

/**
 * The one shape a "take me there" control has in this list.
 *
 * ⚠️ NEW TAB, ALWAYS. Every one of these leaves for Shopify, and a same-tab
 * navigation would throw away whatever they have already pasted into the boxes
 * next to it. `rel="noopener noreferrer"` goes with `target="_blank"` — without
 * it the opened page gets a handle on this one via `window.opener`.
 */
function LinkButton({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 mt-1 mb-0.5 px-3 py-1.5 rounded-md bg-plum text-on-plum text-xs font-medium hover:bg-plum/90"
    >
      {children}
      {/*
        ⚠️ THE ICON IS THE PROMISE THAT THIS TAB SURVIVES. Both of these leave for
        Shopify, and somebody halfway through pasting keys needs to know before
        clicking that they are not about to lose what they have typed. Saying it in
        words would cost a line per button; the convention says it for free.

        aria-hidden because the icon repeats what the link already means and would
        otherwise be announced as a second, nameless thing.
      */}
      <svg
        className="w-3 h-3 shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
        />
      </svg>
    </a>
  );
}
