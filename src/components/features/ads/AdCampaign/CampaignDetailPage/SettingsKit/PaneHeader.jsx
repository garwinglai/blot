"use client";

import EditableName from "./EditableName";

/**
 * The top of every settings pane — campaign, ad set, ad — on the draft builder and
 * the live Setup tab alike.
 *
 * ⚠️ THE NAME IS THE TITLE, THE KIND IS ITS LABEL. It used to be the other way:
 * "Ad set 2" in the heading and the name under it in small grey, truncated. But
 * "Ad set 2" is the same on every campaign; the name is what the owner wrote, what
 * Meta shows in Ads Manager and what tells two ad sets apart. So the kind sits
 * above as a quiet label and the name is set as the heading, wrapping in full.
 *
 * ⚠️ ONE HEADER FOR SIX PANES, BECAUSE THEY HAD DRIFTED. Clicking down the tree, or
 * from a draft to the campaign it launched as, lands on the same page shape.
 *
 * `name` is EditableName's props ({ value, display, placeholder, disabled, title,
 * onSave }). `context` rides on the label ("Ad 3 · in Retargeting"). `children`
 * sits under the title, for a pane with more to say up top (the campaign's numbers).
 */
export default function PaneHeader({ title, name, context = null, actions = null, children = null, className = "mb-5", centerActions = false }) {
  // `centerActions` sits the buttons on the middle of the two title lines instead of the top
  // one, for a header that is a bar of its own (the ad's pinned title) rather than a page top.
  return (
    <div className={className}>
      <div className={`flex min-w-0 justify-between gap-4 ${centerActions ? "items-center" : "items-start"}`}>
        <div className="min-w-0 flex-1">
          {title && (
            <p className="mb-1 truncate text-[11.5px] font-medium text-slate">
              {title}
              {context && <span className="font-normal text-slate/70"> · {context}</span>}
            </p>
          )}
          <h2 className="text-[17px] font-semibold leading-snug text-ink">
            <EditableName {...name} />
          </h2>
        </div>
        {actions && <div className={`flex shrink-0 items-center gap-2 ${centerActions ? "" : "pt-0.5"}`}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}
