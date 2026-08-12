"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/solid";
import {
  normalizeWebsiteUrl,
  setPendingWebsite,
  clearPendingWebsite,
} from "@/lib/onboarding/pendingWebsite";

/**
 * The one thing to do on this page: hand Blot your website. The page opens on it
 * and closes on it, so it's one component rendered twice rather than two that
 * drift.
 *
 * The URL isn't a gate — it's a head start. It rides a cookie through signup so
 * onboarding step 1 is already answered by the time the user gets there, which
 * is the difference between "sign up and then start" and "start". Leaving the
 * field empty still opens signup; only a typed non-URL stops to say so.
 */
export default function UrlCta({ placeholder, cta, onOpenSignup }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    const typed = value.trim();
    if (!typed) {
      // Nothing to carry. Drop anything a previous attempt left behind so the
      // user doesn't land in onboarding staring at a site they backspaced out.
      clearPendingWebsite();
      onOpenSignup();
      return;
    }
    const url = normalizeWebsiteUrl(typed);
    if (!url) {
      setError("That doesn't look like a website. Try www.yourbrand.com");
      return;
    }
    setError(null);
    setPendingWebsite(url);
    onOpenSignup();
  };

  return (
    <div className="w-full max-w-lg">
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 rounded-full border border-ink/15 bg-white/60 p-1.5 pl-5 shadow-sm backdrop-blur-md transition-colors focus-within:border-ink/35"
      >
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          placeholder={placeholder}
          aria-label="Your website"
          autoComplete="url"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-slate/60 focus:outline-none md:text-base"
        />
        <button
          type="submit"
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-coal px-5 py-3 text-sm font-medium text-cream transition-all duration-200 hover:opacity-90 md:px-6 md:text-base"
        >
          {cta}
          <ArrowRightIcon className="h-4 w-4" />
        </button>
      </form>
      {error && (
        <p className="mt-2 pl-5 text-left text-sm text-apricot">{error}</p>
      )}
    </div>
  );
}
