"use client";

// ⚠️ Deep import, not the barrel. `@/services/integrations/shopify` re-exports
// oauth.js, which imports node's `crypto` and breaks the client build.
// tokenGrant.js has no imports, and keeps these scopes identical to the server's.
import { REQUIRED_SCOPES } from "@/services/integrations/shopify/tokenGrant";
import ScopeChip from "./ScopeChip";

/**
 * One chip, comma-separated, because Shopify's Scopes box is a single
 * comma-separated textarea. One paste is right by construction.
 */
const SCOPES_VALUE = REQUIRED_SCOPES.join(",");

/**
 * We start them in their own Shopify admin, not on a developer site.
 *
 * ⚠️ The client-credentials grant only works when the app and the store are in
 * the same Shopify organization. Otherwise it returns `shop_not_permitted`.
 * Entering through Settings > Apps > Develop apps > "Build apps in Dev Dashboard"
 * lands them in the organization that owns the store, so the org matches.
 *
 * A store login is enough for Dev Dashboard access, no Partner account needed.
 * Collaborator accounts have none, which is why the intro says store owner.
 */
const SHOPIFY_ADMIN_APPS = "https://admin.shopify.com/settings/apps";

/**
 * Where step 5 sends them back to.
 *
 * ⚠️ `dev.shopify.com`, not `shopify.dev/dashboard`, which is a hard 404. Both
 * hostnames are real Shopify properties, so the wrong one looks right.
 *
 * A button because step 4 ends in the merchant's Shopify admin, and step 5
 * needs the Dev Dashboard.
 */
const DEV_DASHBOARD = "https://dev.shopify.com/dashboard";

/**
 * The five steps, in Shopify's own words.
 *
 * Every line names the exact label being clicked ("Click Create app"), since the
 * reader is matching words against Shopify in another tab.
 *
 * Each step's actions share one wrapping paragraph rather than one row each, so
 * the list fits without scrolling. Re-measure the column before splitting them.
 *
 * All five stay on screen, not a wizard, because they tab back and forth and
 * need to re-read steps.
 *
 * The steps go stale when Shopify moves a button. If a step does not match,
 * check the real Dev Dashboard first.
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
        Name the box, not just the tab. The Versions page holds many fields, and
        the right one is Scopes, under API access.
      */}
      <Step n={3} title="Add two permissions">
        <Line>Scroll down to API access.</Line>
        <Line>Paste this into the Scopes box:</Line>
        <div className="py-1">
          <ScopeChip value={SCOPES_VALUE} />
        </div>
        {/*
          Releasing takes two clicks. The first opens a confirm dialog with its
          own Release button and optional name and message fields.
        */}
        <Line>Click Release, then Release again. Naming and message are optional.</Line>
      </Step>

      {/*
        Shopify's docs are wrong about this step. There is no "Home" in the left
        panel (the app's own name opens Overview), and Install app is a button in
        the Installs card at the top right, not something to scroll to.

        After installing, the merchant lands on Shopify's "Example Domain"
        placeholder because the App URL is unset. That is expected, since Blot has
        no embedded UI.
      */}
      <Step n={4} title="Install it on your store">
        <Line>In the left panel, click the app name.</Line>
        <Line>Click Install app. Select your store.</Line>
      </Step>

      {/*
        "App settings", not "Settings", is what the sidebar says. The link back is
        needed because installing leaves them in the Shopify admin, and App
        settings lives in the Dev Dashboard.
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
 * Hierarchy comes from size and space, not colour: 15px semibold title over
 * 14px body, tight inside a step (space-y-1) and generous between steps
 * (space-y-5 on the list).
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
 * `text-ink/75`, not `text-slate`. These lines are the primary content, and
 * `ink/75` reads at about 7:1 on the raised surface in both themes while still
 * sitting below the full `ink` step titles.
 */
function Line({ children }) {
  return <p className="text-sm text-ink/75 leading-relaxed">{children}</p>;
}

/**
 * The one shape a "take me there" control has in this list.
 *
 * ⚠️ New tab, always. A same-tab navigation to Shopify would throw away whatever
 * is already pasted into the boxes. `rel="noopener noreferrer"` keeps the opened
 * page from reaching this one via `window.opener`.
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
        The external-link icon tells them this tab, and what they typed, survives.
        aria-hidden because it repeats what the link already means.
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
