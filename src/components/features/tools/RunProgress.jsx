import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * "Blot is working", and the checklist under it.
 *
 * Shared with the route's loading.jsx on purpose: the report page is an async
 * server component, so there is a moment before it renders at all, and using
 * the same component both sides means the skeleton and the live version
 * cannot drift.
 *
 * Not a client component. It renders no state and no handlers, which is what
 * lets `loading.jsx` use it. Keep it that way: adding a hook here would force
 * the skeleton into the client bundle for no reason.
 *
 * @param {Array<{step: string, label: string}>} steps
 * @param {Object} live        step id -> { status, done }, empty before the stream opens
 * @param {number} activeIndex which row is in flight, or -1 for none
 */
export default function RunProgress({ steps, live = {}, activeIndex = 0 }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink sm:text-3xl">Blot is working</h1>
      {/* The ask comes first because leaving genuinely costs them something:
          navigating away aborts the request mid-analysis. The run is handed
          back so their link still works and the free run is not burned (see
          the run route), but they still have to come back and start over. */}
      <p className="mt-2 text-slate">
        Don&apos;t leave this page. We&apos;ll show you the results here in about a minute and email
        you a copy.
      </p>

      <ul className="mt-8 flex flex-col gap-3">
        {steps.map((planned, index) => {
          const state = live[planned.step];
          const done = !!state?.done;
          const active = index === activeIndex;

          return (
            <li key={planned.step} className="flex items-center gap-3">
              {/* The in-flight state spins rather than pulses: a pulsing dot
                  is easy to miss and reads as static right when somebody is
                  deciding whether the page has hung. */}
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                  done
                    ? "border border-plum bg-plum text-on-plum"
                    : active
                      ? "border-2 border-plum border-t-transparent motion-safe:animate-spin"
                      : "border border-silver"
                }`}
              >
                {done ? <CheckIcon className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
              {/* Waiting rows are `text-slate`, not `text-slate/50`: fading it
                  to half opacity drops contrast below the 4.5:1 body-text
                  minimum against the dark page. The icon already carries the
                  state, so weight carries the emphasis instead of
                  transparency. */}
              <span className={active ? "font-medium text-ink" : "text-slate"}>
                {state?.status || planned.label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * What every tool does first, so the route's loading state can show something
 * true before it knows which tool this even is.
 */
export const FIRST_STEP = [{ step: "business", label: "Checking your website" }];
