"use client";

import { Input } from "@/components/ui/Input";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import {
  WEEKDAYS,
  TIME_OPTIONS,
  zoneLabel,
  describeSchedule,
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
 * ⚠️ EVERY FIELD IS FULL WIDTH, and that is a rule rather than a preference. A native
 * select sizes to its longest option, so left alone these fields each stop at a
 * different place and the form reads as a pile of unrelated controls instead of one
 * thing being filled in. The day picker gets its own row for the same reason: two
 * half-width selects side by side would break the column the eye is following.
 *
 * ⚠️ THE SENTENCE AT THE BOTTOM IS THE POINT. Four controls can combine into
 * something the owner didn't mean, and the only reliable check is reading it back in
 * words. It is plum because it is Blot's half of the deal — what Blot will do,
 * stated before they commit to it.
 */
export default function ScheduleForm({ value, onChange, campaigns }) {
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

      <Field label="Campaign to watch">
        <SelectDropdown
          fullWidth
          value={value.campaign_entity_id || ""}
          onChange={(v) => set({ campaign_entity_id: v })}
          options={[
            { key: "", label: hasCampaigns ? "Choose a campaign" : "No live campaigns yet" },
            ...campaigns.map((c) => ({ key: c.id, label: c.name })),
          ]}
        />
        {/* Only said when it explains the empty list. Repeating the rule to someone
            who can already see their campaigns is a line they read once and never again. */}
        {!hasCampaigns && (
          <Hint>Blot can only watch a campaign that&rsquo;s live on Meta.</Hint>
        )}
      </Field>

      <Field label="How often">
        <SelectDropdown
          fullWidth
          value={value.cadence}
          onChange={(v) => set({ cadence: v })}
          options={CADENCES}
        />
      </Field>

      {value.cadence === "weekly" && (
        <Field label="Which day">
          <SelectDropdown
            fullWidth
            value={String(value.weekday ?? 1)}
            onChange={(v) => set({ weekday: Number(v) })}
            options={WEEKDAYS.map((d) => ({ key: String(d.value), label: d.label }))}
          />
        </Field>
      )}

      {value.cadence === "monthly" && (
        <Field label="Which day">
          <SelectDropdown
            fullWidth
            value={String(value.day_of_month ?? 1)}
            onChange={(v) => set({ day_of_month: Number(v) })}
            options={DAYS_OF_MONTH}
          />
          {/* Better said here than discovered in February by someone who picked the 30th. */}
          <Hint>Stops at {MAX_DAY_OF_MONTH} so the report lands every month, February included.</Hint>
        </Field>
      )}

      <Field label="What time">
        <SelectDropdown
          fullWidth
          value={`${value.hour}:${value.minute}`}
          onChange={(v) => {
            const [hour, minute] = v.split(":").map(Number);
            set({ hour, minute });
          }}
          options={TIME_OPTIONS.map((t) => ({ key: `${t.hour}:${t.minute}`, label: t.label }))}
        />
        <Hint>Your timezone: {zoneLabel(value.timezone)}</Hint>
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
        {describeSchedule(value, { withZone: true })}
      </p>
    </div>
  );
}

/**
 * ⚠️ THE LABEL WRAPS THE CONTROL, it doesn't just sit above it. SelectDropdown takes
 * no id, so a sibling <label> would announce nothing to a screen reader and clicking
 * it would focus nothing — the same detached-label bug the Input primitive exists to
 * prevent. Wrapping gives implicit association with no id to thread through.
 *
 * The label copy matches Input's own (text-sm, slate) so a select and a text field
 * stacked together read as two of the same thing.
 */
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate mb-1">{label}</span>
      {children}
    </label>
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
