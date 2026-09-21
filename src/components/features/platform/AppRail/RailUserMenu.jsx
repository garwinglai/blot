"use client";

import { useCallback, useRef, useState } from "react";
import {
  ArrowRightStartOnRectangleIcon,
  BellIcon,
  ChevronUpDownIcon,
  ClockIcon,
  CreditCardIcon,
  PuzzlePieceIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { useClickOutside, useUser } from "@/hooks";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { signOutUser } from "@/lib/auth/signOut";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";
import { useRail, useRailMenu } from "./RailContext";
import ThemeChoice from "./ThemeChoice";

/**
 * The foot of the rail: who is signed in, and the menu that used to be a nav row.
 *
 * ⚠️ SETTINGS LOST ITS ROW ON PURPOSE. It was a destination in a list of five real
 * ones, and it is not the same kind of thing — nobody opens Settings the way they
 * open Campaigns. It lives here, behind the face of the account it configures,
 * which is where every app this reads like puts it, and the rail is a row shorter
 * for it. The panel itself is unchanged: these rows open the same
 * `?panel=settings&tab=…` deep links the row did.
 *
 * ⚠️ INTEGRATIONS IS A SETTINGS TAB AGAIN, 2026-09-14, OWNER'S CALL. It is a
 * once-per-account job, not a destination, so it lives here with the rest of
 * Settings rather than as a rail row. The tutorial holds it shut until the Meta
 * step, so its row hides until then, the same as its tab.
 *
 * ⚠️ USAGE ARRIVED HERE, AND IT DID NOT GET ITS OWN ROW. It used to be a rail
 * row with a popover of credit bars — the same bars the billing tab draws, one
 * click further on. Two rows landing on `?panel=settings&tab=billing` would be
 * the same duplication moved indoors, so the billing row carries both words
 * instead: people hunting for "usage" and people hunting for "billing" find the
 * one screen that answers either.
 */
// ⚠️ SAME ORDER AS SettingsPanel's TABS. Two lists open the same five tabs, and a
// menu that lists them in a different order than the tab bar it opens makes the
// person re-find the thing they just clicked.
const SETTINGS_ITEMS = [
  { tab: "account", label: "Account", icon: UserIcon },
  { tab: "billing", label: "Billing and usage", icon: CreditCardIcon },
  { tab: "scheduler", label: "Auto Agent", icon: ClockIcon },
  { tab: "notifications", label: "Notifications", icon: BellIcon },
  { tab: "integrations", label: "Integrations", icon: PuzzlePieceIcon, feature: FEATURE.INTEGRATIONS },
];

// Two letters off the name, or off the email when there is no name. Enough to
// tell one account from another, which is all this has to do.
function initialsFrom(name, email) {
  const source = (name || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2);
    return letters.toUpperCase();
  }
  return (email || "?").slice(0, 2).toUpperCase();
}

export default function RailUserMenu() {
  const { expanded } = useRail();
  const { user, userName, email } = useUser();
  const { activePanel, openPanel, isUnlocked } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setOpen(false));
  useRailMenu("account", open);

  const avatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || null;
  const initials = initialsFrom(userName, email);

  const goToSettings = useCallback(
    (tab) => {
      setOpen(false);
      openPanel("settings", { tab });
    },
    [openPanel]
  );

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    // Handles the redirect itself, as a full page load so none of this user's
    // cached data survives into the next session.
    await signOutUser();
  }, [signingOut]);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={email ? `Account: ${email}` : "Account"}
        title={expanded ? undefined : email || "Account"}
        className={`flex w-full items-center gap-2.5 rounded-md px-[9px] py-1.5 text-left transition-colors ${
          activePanel === "settings"
            ? "bg-slate/10"
            : "hover:bg-slate/5"
        }`}
      >
        {/* ⚠️ A 22px FACE ON AN 18px COLUMN, CENTRED ON THE COLUMN'S AXIS. The
            avatar is the one glyph in the rail that is bigger than the rest — 18px
            is too small for a face — so it takes an 18px slot in the flow and is
            absolutely centred inside it, overhanging two pixels each side. A 22px
            slot pushed it four pixels right of every icon above it, and dropping a
            22px child into an 18px grid cell did not centre it either. */}
        <span className="relative h-[18px] w-[18px] shrink-0">
          <span className="absolute left-1/2 top-1/2 grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full bg-plum text-[9px] font-semibold text-on-plum">
            {avatarUrl ? (
              // Plain <img>: the URL is a Google CDN host we don't control, and
              // next/image would need it allow-listed in next.config to render at
              // all — a broken avatar for every OAuth account.
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              initials
            )}
          </span>
        </span>
        <span
          aria-hidden={!expanded}
          className={`min-w-0 flex-1 truncate text-[11px] leading-none text-slate transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0"
          }`}
        >
          {email || " "}
        </span>
        {/* ⚠️ THE ONLY THING SAYING THIS ROW OPENS SOMETHING. An email address
            beside a face reads as a status line, not a control — and Settings
            lives behind it now, so without this the way into Account, Billing and
            Sign out is a row nobody knows to press. Up-and-down rather than a
            single chevron: it means "there is more here" without promising which
            way it will open. It fades with the rail, because at 48px there is no
            room for it and the avatar is the affordance. */}
        <ChevronUpDownIcon
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 text-slate transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0"
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute bottom-0 left-full z-50 ml-4 w-60 overflow-hidden rounded-xl border border-slate/20 bg-raised shadow-lg"
        >
          <div className="border-b border-slate/10 px-3 py-2.5">
            {userName ? (
              <p className="truncate text-[13px] font-medium text-ink">{userName}</p>
            ) : null}
            <p className="truncate text-[11px] text-slate">{email || "Signed in"}</p>
          </div>

          <div className="py-1">
            {SETTINGS_ITEMS.filter((item) => !item.feature || isUnlocked(item.feature)).map(
              ({ tab, label, icon: Icon }) => (
                <MenuRow key={tab} icon={Icon} label={label} onClick={() => goToSettings(tab)} />
              )
            )}
          </div>

          {/* The theme switch is the one control that acts rather than navigates,
              so it sits in its own group. It is three settings rather than a
              toggle — see ThemeChoice. */}
          <div className="border-t border-slate/10">
            <ThemeChoice />
          </div>

          <div className="border-t border-slate/10 py-1">
            <MenuRow
              icon={ArrowRightStartOnRectangleIcon}
              label={signingOut ? "Signing out..." : "Sign out"}
              onClick={handleSignOut}
              disabled={signingOut}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MenuRow({ icon: Icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] text-ink transition-colors hover:bg-slate/5 disabled:opacity-50"
    >
      <Icon className="h-4 w-4 shrink-0 text-slate" />
      {label}
    </button>
  );
}
