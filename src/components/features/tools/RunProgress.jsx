import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * "Blot is working", and the checklist under it.
 *
 * ⚠️ SHARED WITH THE ROUTE'S loading.jsx ON PURPOSE. The report page is an async
 * server component, so there is a moment before it renders at all — and if that
 * moment showed nothing, or showed different chrome, the visitor would watch the
 * page change shape underneath them right after being told not to leave it. Same
 * component both sides means the skeleton and the live version are the same
 * thing with different data, and cannot drift.
 *
 * ⚠️ NOT A CLIENT COMPONENT. It renders no state and no handlers, which is what
 * lets `loading.jsx` use it. Keep it that way: adding a hook here would force the
 * skeleton into the client bundle for no reason.
 *
 * @param {Array<{step: string, label: string}>} steps
 * @param {Object} live        step id -> { status, done }, empty before the stream opens
 * @param {number} activeIndex which row is in flight, or -1 for none
 */
export default function RunProgress({ steps, live = {}, activeIndex = 0 }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink sm:text-3xl">Blot is working</h1>
      {/* ⚠️ THE ASK COMES FIRST BECAUSE LEAVING GENUINELY COSTS THEM SOMETHING.
          Navigating away aborts the request, which stops the analysis mid-way —
          the run is handed back so their link still works and the free run is not
          burned (see the run route), but they still have to come back and start
          it again. */}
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
              {/* ⚠️ THE IN-FLIGHT STATE SPINS RATHER THAN PULSES. A pulsing dot
                  inside a ring is easy to miss and reads as static the moment the
                  page is still — which is exactly when somebody is deciding
                  whether it has hung. A rotating arc is unambiguous motion. */}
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
              {/* ⚠️ WAITING ROWS ARE `text-slate`, NOT `text-slate/50`. Fading the
                  token to half opacity took it from its rated 6.5:1 down to
                  2.54:1 against the dark page — under half the 4.5:1 body-text
                  minimum, and the reason the whole checklist read as greyed-out
                  and dead. The state is already unambiguous from the icon: a
                  spinning arc, a filled check, or an empty ring. Weight carries
                  the emphasis instead of transparency, which cannot fall below
                  legible. */}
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
