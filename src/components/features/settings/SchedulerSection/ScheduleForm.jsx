"use client";

import { Input } from "@/components/ui/Input";
import { SelectPopover } from "@/components/ui/SelectPopover";
import {
  WEEKDAYS,
  TIME_OPTIONS,
  zoneLabel,
  describeWindow,
  windowPhrase,
  ordinal,
} from "@/lib/scheduler/describeSchedule";
import { MAX_DAY_OF_MONTH } from "@/lib/scheduler/scheduleInput";

const CADENCES = [
  { key: "daily", label: "Every day" },
  { key: "weekly", label: "Every week" },
  { key: "monthly", label: "Every month" },
];

// "The 1st", "The 2nd" — the same words the summary sentence uses, from the same
// helper, so the option someone picks is the option they see read back to them.
const DAYS_OF_MONTH = Array.from({ length: MAX_DAY_OF_MONTH }, (_, i) => ({
  key: String(i + 1),
  label: `The ${ordinal(i + 1)}`,
}));

/**
 * The fields of a schedule. Owned by whoever renders it, so the create modal and a
 * future edit view can't drift into different rules.
 *
 * ⚠️ NO NATIVE <select> HERE, AND THE TIME LIST IS WHY. A native select's list is
 * drawn by the operating system: it cannot be styled, so it lands in the middle of a
 * branded modal as a grey macOS menu with a green highlight, and it cannot be
 * height-capped, so 48 times open as a column taller than the screen. SelectPopover
 * is the house control for this — portalled, capped, scrollable, and it opens on the
 * value you already chose. The day picker gets its own row rather than sharing one
 * with the cadence, so every field starts and ends in the same place.
 *
 * ⚠️ THE SENTENCE AT THE BOTTOM IS THE POINT. Four controls can combine into
 * something the owner didn't mean, and the only reliable check is reading it back in
 * words. It is plum because it is Blot's half of the deal — what Blot will do,
 * stated before they commit to it. It reads back the WINDOW, not the picked time,
 * because the window is what Blot actually promises.
 */
export default function ScheduleForm({ value, onChange, campaigns = [], lockedCampaignName = null }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const hasCampaigns = campaigns.length > 0;

  return (
    <div className="space-y-5">
      <Input
        label="Name"
        value={value.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="Morning check"
        maxLength={60}
      />

      {/* ⚠️ A PICKER WITH ONE ANSWER IS NOT A CHOICE. Opened from a campaign's own plan the
          subject is already settled, and offering a list there invites the owner to point this
          agent at a different campaign than the page they are standing on. It also could not
          answer honestly: the list only holds LIVE campaigns, so a draft's own agent would show
          "No live campaigns yet" above a working form. Named, not chosen. */}
      {lockedCampaignName ? (
        <Field label="Campaign to watch">
          <p className="rounded-lg border border-silver bg-sand/40 px-3 py-2 text-sm text-ink">{lockedCampaignName}</p>
        </Field>
      ) : (
      <Field label="Campaign to watch">
        <SelectPopover
          ariaLabel="Campaign to watch"
          value={value.campaign_entity_id || null}
          onChange={(v) => set({ campaign_entity_id: v })}
          // The placeholder is the TRIGGER's text, not a row in the list. A "Choose a
          // campaign" option you can select is a choice that means nothing.
          triggerLabel={value.campaign_entity_id
            ? undefined
            : (hasCampaigns ? "Choose a campaign" : "No live campaigns yet")}
          options={campaigns.map((c) => ({ key: c.id, label: c.name }))}
        />
        {/* Only said when it explains the empty list. Repeating the rule to someone
            who can already see their campaigns is a line they read once and never again.
            ⚠️ IT NO LONGER SAYS "ONLY A LIVE CAMPAIGN". An agent can be set on a campaign that
            has not launched, so the empty list now means there are no campaigns at all. */}
        {!hasCampaigns && (
          <Hint>Build a campaign first, then Blot can watch it.</Hint>
        )}
      </Field>
      )}

      <Field label="How often">
        <SelectPopover
          ariaLabel="How often"
          value={value.cadence}
          onChange={(v) => set({ cadence: v })}
          options={CADENCES}
        />
      </Field>

      {value.cadence === "weekly" && (
        <Field label="Which day">
          <SelectPopover
            ariaLabel="Which day of the week"
            value={String(value.weekday ?? 1)}
            onChange={(v) => set({ weekday: Number(v) })}
            options={WEEKDAYS.map((d) => ({ key: String(d.value), label: d.label }))}
          />
        </Field>
      )}

      {value.cadence === "monthly" && (
        <Field label="Which day">
          <SelectPopover
            ariaLabel="Which day of the month"
            value={String(value.day_of_month ?? 1)}
            onChange={(v) => set({ day_of_month: Number(v) })}
            options={DAYS_OF_MONTH}
          />
          {/* Better said here than discovered in February by someone who picked the 30th. */}
          <Hint>Stops at {MAX_DAY_OF_MONTH} so the report lands every month, February included.</Hint>
        </Field>
      )}

      {/* ⚠️ THE LABEL ASKS WHEN THEY WANT IT BY, BECAUSE THAT IS WHAT THE FIELD MEANS. The run
          starts two hours earlier so the read is waiting at the time they name, and the hint
          says so with the actual numbers rather than leaving them to notice a mismatch between
          the time they chose and the time the report showed up. */}
      <Field label="Have it ready by">
        <SelectPopover
          ariaLabel="Have it ready by"
          value={`${value.hour}:${value.minute}`}
          onChange={(v) => {
            const [hour, minute] = v.split(":").map(Number);
            set({ hour, minute });
          }}
          options={TIME_OPTIONS.map((t) => ({ key: `${t.hour}:${t.minute}`, label: t.label }))}
        />
        <Hint>
          Blot starts two hours early so it is done in time, so your analysis arrives between{" "}
          {windowPhrase(value.hour, value.minute)}. Your timezone: {zoneLabel(value.timezone)}
        </Hint>
      </Field>

      {/* ⚠️ NOT a Field. Field is a <label>, and a label belongs to exactly one
          control — wrapping both checkboxes in it would make "Send notifications"
          toggle whichever came first. A fieldset is the element for a group. */}
      <fieldset>
        <legend className="block text-sm font-medium text-slate mb-1">Send notifications</legend>
        <div className="space-y-2.5 pt-0.5">
          <Check
            checked={value.notify_in_app}
            onChange={(v) => set({ notify_in_app: v })}
            label="In the app"
          />
          <Check
            checked={value.notify_email}
            onChange={(v) => set({ notify_email: v })}
            label="By email"
          />
        </div>
      </fieldset>

      <p className="rounded-lg border border-plum/20 bg-plum/5 px-3.5 py-3 text-[13px] leading-relaxed text-ink">
        {describeWindow(value, { withZone: true })}
      </p>
    </div>
  );
}

/**
 * ⚠️ A DIV, NOT A LABEL — and that changed when the control did. A <label> can only
 * name a form control, and SelectPopover's trigger is a <button>, which is not one:
 * wrapping it would produce a label that names nothing and a click target that does
 * nothing. The heading here is visual, and every popover carries the same words as
 * its `ariaLabel`, which IS its accessible name.
 *
 * The copy matches Input's own label (text-sm, slate) so a popover and a text field
 * stacked together read as two of the same thing.
 */
function Field({ label, children }) {
  return (
    <div>
      <span className="block text-sm font-medium text-slate mb-1">{label}</span>
      {children}
    </div>
  );
}

function Hint({ children }) {
  return <p className="mt-1.5 text-xs text-slate">{children}</p>;
}

/**
 * ⚠️ `accent-plum`, NOT `text-plum`. A native checkbox ignores text colour entirely,
 * so the old class did nothing and these rendered in the browser's default blue —
 * the one colour in the product that belongs to nobody. `accent-*` is what actually
 * paints the box.
 */
function Check({ checked, onChange, label }) {
  return (
    <label className="flex w-fit items-center gap-2.5 text-sm text-ink cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-silver accent-plum focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
      />
      {label}
    </label>
  );
}
