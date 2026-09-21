"use client";

import { Input } from "@/components/ui/Input";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import { WEEKDAYS, TIME_OPTIONS, zoneLabel, describeSchedule } from "@/lib/scheduler/describeSchedule";
import { MAX_DAY_OF_MONTH } from "@/lib/scheduler/scheduleInput";

const CADENCES = [
  { key: "daily", label: "Every day" },
  { key: "weekly", label: "Every week" },
  { key: "monthly", label: "Every month" },
];

const DAYS_OF_MONTH = Array.from({ length: MAX_DAY_OF_MONTH }, (_, i) => ({
  key: String(i + 1), label: String(i + 1),
}));

/**
 * The fields of a schedule. Owned by whoever renders it, so the create modal and a
 * future edit view can't drift into different rules.
 *
 * ⚠️ THE SENTENCE AT THE BOTTOM IS THE POINT. Four controls can combine into
 * something the owner didn't mean, and the only reliable check is reading it back in
 * words, with the timezone named. "Every Tuesday at 7:00 AM PDT" is something a
 * person can confirm; a cadence dropdown and a time dropdown are not.
 */
export default function ScheduleForm({ value, onChange, campaigns }) {
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-4">
      {/* Input binds its own label by id — don't wrap this one in a Field. */}
      <Input
        label="Name"
        value={value.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="Morning check"
        maxLength={60}
      />

      <Field label="Campaign to watch">
        <SelectDropdown
          value={value.campaign_entity_id || ""}
          onChange={(v) => set({ campaign_entity_id: v })}
          options={[
            { key: "", label: campaigns.length ? "Choose a campaign" : "No live campaigns" },
            ...campaigns.map((c) => ({ key: c.id, label: c.name })),
          ]}
        />
        <p className="mt-1.5 text-xs text-slate">Only campaigns live on Meta can be watched.</p>
      </Field>

      <Field label="How often">
        <div className="flex gap-2">
          <SelectDropdown
            value={value.cadence}
            onChange={(v) => set({ cadence: v })}
            options={CADENCES}
            className="flex-1"
          />
          {value.cadence === "weekly" && (
            <SelectDropdown
              value={String(value.weekday ?? 1)}
              onChange={(v) => set({ weekday: Number(v) })}
              options={WEEKDAYS.map((d) => ({ key: String(d.value), label: d.label }))}
              className="flex-1"
            />
          )}
          {value.cadence === "monthly" && (
            <SelectDropdown
              value={String(value.day_of_month ?? 1)}
              onChange={(v) => set({ day_of_month: Number(v) })}
              options={DAYS_OF_MONTH}
              className="flex-1"
            />
          )}
        </div>
        {value.cadence === "monthly" && (
          // Better said here than discovered in February by someone who picked the 30th.
          <p className="mt-1.5 text-xs text-slate">
            Days stop at {MAX_DAY_OF_MONTH} so the report lands every month, February included.
          </p>
        )}
      </Field>

      <Field label="What time">
        <SelectDropdown
          value={`${value.hour}:${value.minute}`}
          onChange={(v) => {
            const [hour, minute] = v.split(":").map(Number);
            set({ hour, minute });
          }}
          options={TIME_OPTIONS.map((t) => ({ key: `${t.hour}:${t.minute}`, label: t.label }))}
        />
        <p className="mt-1.5 text-xs text-slate">
          Your time ({zoneLabel(value.timezone)}). It stays this hour when the clocks change.
        </p>
      </Field>

      <Field label="How to hear about it">
        <div className="space-y-2">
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
      </Field>

      <p className="rounded-lg bg-slate/5 px-3 py-2.5 text-[13px] text-ink">
        {describeSchedule({ ...value, timezone: value.timezone }, { withZone: true })}
      </p>
    </div>
  );
}

/**
 * ⚠️ THE LABEL WRAPS THE CONTROL, it doesn't just sit above it. SelectDropdown takes
 * no id, so a sibling <label> would announce nothing to a screen reader and clicking
 * it would focus nothing — the same detached-label bug the Input primitive exists to
 * prevent. Wrapping gives implicit association with no id to thread through.
 */
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-ink mb-1.5">{label}</span>
      {children}
    </label>
  );
}

function Check({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-slate/40 text-plum focus:ring-plum/60"
      />
      {label}
    </label>
  );
}
