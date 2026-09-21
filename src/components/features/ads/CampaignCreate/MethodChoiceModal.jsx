"use client";

import { ChoiceModal } from "@/components/ui";
import { CAMPAIGN_METHODS } from "./campaignMethods";

/**
 * The fork at the top of every new campaign: does Blot build it, or does the
 * owner, with Blot alongside? The wording of both options lives in
 * campaignMethods.js, the one place the two methods are named.
 */
export default function MethodChoiceModal({ isOpen, value, onChange, onCancel, onContinue }) {
  return (
    <ChoiceModal
      isOpen={isOpen}
      title="How do you want to create the campaign?"
      options={CAMPAIGN_METHODS}
      value={value}
      onChange={onChange}
      onCancel={onCancel}
      onContinue={onContinue}
      detailPlaceholder="Pick one to see how it works. You can switch later by starting over."
    />
  );
}
