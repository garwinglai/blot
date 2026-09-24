"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { getUserTimeZone } from "@/lib/utils/timezone";
import { agentStartNotice } from "@/lib/scheduler/startNotice";
import ScheduleForm from "./ScheduleForm";

/**
 * Create an agent, or edit one. One modal for both, so the two can't drift into
 * offering different fields or different rules — the form is shared, and so is the
 * validation behind it (validateScheduleInput runs on create and edit alike).
 *
 * ⚠️ THE TIMEZONE IS CAPTURED ON CREATE ONLY. It is the one moment we can know it:
 * the server runs in UTC and we keep no timezone on the account. On EDIT the stored
 * zone is kept rather than re-read from the browser — someone editing the wording of
 * an agent from an airport lounge is not asking for their 7am to move to Frankfurt.
 */
export default function ScheduleModal({
  isOpen,
  onClose,
  campaigns = [],
  schedule = null,
  onSubmit,
  // Opened from one campaign's plan: the subject is fixed and named rather than picked.
  lockedCampaignName = null,
  // Seeds a NEW agent's fields (the campaign it belongs to, the hour Blot defaults to), so a
  // campaign-scoped create does not open on an empty picker the owner has to answer twice.
  defaults = null,
  /**
   * Remove this agent altogether. Optional, and the CALLER opens the confirm step rather than
   * this modal nesting one inside itself.
   */
  onDelete = null,
  /**
   * Pause or restart the agent. `toggle` is "pause", "resume", or null for no control at all.
   *
   * ⚠️ NULL UNLESS THE CAMPAIGN IS LIVE, AND THAT KEEPS THE 2026-09-22 OWNER CALL RATHER THAN
   * REVERSING IT. A pause control used to read "Turn back on" on every agent opened from a
   * plan, because an agent waiting for its campaign to launch is switched off: the one button
   * offered to a brand-new agent invited the owner to turn on something that was never off.
   * Worse, it could not have worked — PATCH re-parks an agent on a campaign that is not live
   * yet, beating an `is_active: true` in the same request, so the button would have appeared to
   * do nothing. On a LIVE campaign both directions are real, and that is the only place the
   * caller passes one. See `agentToggle`.
   */
  toggle = null,
  onToggle = null,
  // When the agent will actually start. A live campaign gets the date of its first report; a
  // paused or unlaunched one gets the reason nothing will run yet and the one thing that fixes
  // it. `wentLiveAt` is the tiebreaker between "never launched" and "paused".
  isLive = false,
  wentLiveAt = null,
  // The heading. Defaults to the settings wording; the plan footer passes "Auto-agent" so the
  // modal is named the same thing as the control that opened it.
  title = null,
}) {
  const editing = !!schedule;
  const [form, setForm] = useState(() => (schedule ? fromSchedule(schedule) : { ...blank(), ...(defaults || {}) }));
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState(null);


  const close = () => {
    if (saving) return;
    setError(null);
    onClose();
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSubmit(form);
      onClose();
    } catch (err) {
      // The server's own words. It knows why it refused — a campaign that went paused
      // between opening this and saving, say — and we don't.
      setError(err.message || "Couldn't save that agent");
    } finally {
      setSaving(false);
    }
  };

  const runToggle = async () => {
    setToggling(true);
    setError(null);
    try {
      await onToggle();
      onClose();
    } catch (err) {
      setError(err.message || "Couldn't change that agent");
    } finally {
      setToggling(false);
    }
  };

  const busy = saving || toggling;

  /**
   * ⚠️ TWO CALLERS, TWO WAYS OF KNOWING WHICH CAMPAIGN THIS IS. The footer chip fixes the
   * campaign and hands over its state; Settings hands over a PICKER, so the answer moves with
   * whatever the owner just chose. Reading the props in picker mode would tell someone who just
   * picked a live campaign that it is not live.
   *
   * Nothing is said until something is picked: before that there is no campaign to describe.
   */
  const picking = campaigns.length > 0;
  const picked = picking ? campaigns.find((c) => c.id === form.campaign_entity_id) || null : null;
  const campaignLive = picking ? picked?.status === "live" : isLive;
  const notice = picking && !picked
    ? null
    : agentStartNotice(form, {
      isLive: campaignLive,
      wentLiveAt: picking ? picked?.went_live_at || null : wentLiveAt,
      editing,
    });

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={title || (editing ? "Edit agent" : "New agent")}
      maxWidth="max-w-lg"
      showCloseButton
      footer={(
        <div className="flex items-center justify-between gap-2">
          {/* ⚠️ TWO GROUPS, SPLIT BY WHAT THEY ACT ON. The left acts on the AGENT and leaves the
              dialog (delete it, stop it, start it); the right finishes with the dialog itself.
              Putting Pause beside Save made two buttons that both looked like "commit my edits"
              while only one of them was. */}
          <div className="flex items-center gap-2">
            {onDelete && editing ? (
              <Button variant="danger-subtle" onClick={onDelete} disabled={busy}>Delete agent</Button>
            ) : null}
            {toggle && onToggle && editing ? (
              <Button variant="secondary" onClick={runToggle} loading={toggling} disabled={saving}>
                {toggle === "pause" ? "Pause" : "Turn on"}
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
            <Button onClick={submit} loading={saving} disabled={toggling || !form.name?.trim() || !form.campaign_entity_id}>
              {editing ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      )}
    >
      {/**
        * ⚠️ WHAT IT DOES, BEFORE WHEN IT DOES IT. Everything below this line is timing, and the
        * pill that opens this modal has room for a cadence and nothing else, so without a line
        * here the owner can set an agent up having never been told what one produces.
        *
        * The third clause is not filler. Approval before anything reaches Meta is the promise
        * this whole product rests on, and "an agent that watches my campaign" is exactly the
        * phrase that makes someone wonder whether it also acts on its own.
        */}
      <p className="mb-5 text-sm leading-relaxed text-slate">
        Blot monitors your campaign, tells you what changed and what to do next, and never
        changes anything on Meta without your approval.
      </p>

      {/**
        * ⚠️ THIS SLOT IS NEVER EMPTY WHEN IT HAS SOMETHING TO SAY, and the empty case was the
        * bug. A new agent on a LIVE campaign starts spending at the next window while the button
        * looks identical to the one on a draft, so it names the moment. On a campaign that is
        * NOT live it says so, and says what would start it — otherwise the owner sets up a
        * morning report and finds out by its absence.
        *
        * ⚠️ NO PRICE IN THIS LINE. Credits are metered on actual usage rather than a fixed
        * per-analysis charge, so any number here would be invented.
        */}
      {notice && (
        <p className={`mb-5 rounded-lg border px-3 py-2 text-[13px] leading-relaxed ${
          campaignLive ? "border-plum/20 bg-plum/[0.05] text-ink" : "border-apricot/30 bg-apricot/[0.08] text-ink"
        }`}>
          {notice}
        </p>
      )}

      <ScheduleForm value={form} onChange={setForm} campaigns={campaigns} lockedCampaignName={lockedCampaignName} />
      {error && <p className="mt-3 text-sm text-apricot-deep">{error}</p>}
    </Modal>
  );
}

/** A new agent's defaults: the morning report, both channels, their zone. */
function blank() {
  return {
    name: "",
    campaign_entity_id: "",
    cadence: "daily",
    weekday: 1,
    day_of_month: 1,
    hour: 7,
    minute: 0,
    timezone: getUserTimeZone() || "UTC",
    notify_in_app: true,
    notify_email: true,
  };
}

/**
 * An existing agent, as the form's fields.
 *
 * The day fields fall back to a sensible default rather than null: a daily agent has
 * no weekday stored, and switching it to weekly must land on a real day instead of an
 * empty picker the owner has to notice.
 */
function fromSchedule(s) {
  return {
    name: s.name || "",
    campaign_entity_id: s.campaign_entity_id || "",
    cadence: s.cadence || "daily",
    weekday: s.weekday ?? 1,
    day_of_month: s.day_of_month ?? 1,
    hour: s.hour ?? 7,
    minute: s.minute ?? 0,
    timezone: s.timezone || getUserTimeZone() || "UTC",
    notify_in_app: s.notify_in_app ?? true,
    notify_email: s.notify_email ?? true,
  };
}
