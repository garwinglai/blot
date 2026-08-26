"use client";

import { Modal } from "@/components/ui";
import DetailGrid from "./DetailGrid";
import OnboardingTrail from "./OnboardingTrail";
import PhasePill from "./PhasePill";
import OpenAccountButton from "./OpenAccountButton";
import {
  accountRows,
  onboardingRows,
  surveyRows,
  creditRows,
  activityRows,
} from "./detailRows";

function Section({ title, children }) {
  return (
    <section className="border-t border-slate/15 pt-4">
      <h3 className="text-xs uppercase tracking-wide text-slate mb-2.5">{title}</h3>
      {children}
    </section>
  );
}

export default function UserDetailModal({ user, onClose }) {
  const o = user.onboarding;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={user.email}
      maxWidth="max-w-2xl"
      showCloseButton
      titleAccessory={<PhasePill onboarding={o} />}
      heightClass="h-[85vh]"
    >
      <div className="space-y-4">
        {/* First, because it is the only thing here you do rather than read. */}
        <OpenAccountButton user={user} />

        <Section title="Account">
          <DetailGrid rows={accountRows(user)} />
        </Section>

        <Section title="Onboarding">
          {/* A signup with no profile row never reached step one, so a trail
              would be seven empty circles pretending to be progress. */}
          {user.hasProfile ? (
            <div className="space-y-3">
              <OnboardingTrail trail={o.trail} />
              <DetailGrid rows={onboardingRows(o)} />
            </div>
          ) : (
            <p className="text-sm text-slate">
              No profile row — the account exists in auth and nothing else.
            </p>
          )}
        </Section>

        <Section title="Survey">
          <DetailGrid rows={surveyRows(o)} />
        </Section>

        <Section title="Credits">
          <DetailGrid rows={creditRows(user)} />
        </Section>

        <Section title="Activity">
          <DetailGrid rows={activityRows(user)} />
        </Section>
      </div>
    </Modal>
  );
}
