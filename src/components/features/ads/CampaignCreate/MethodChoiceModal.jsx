"use client";

import { ChoiceModal } from "@/components/ui";

/**
 * The fork at the top of every new campaign: does Blot build it, or does the
 * owner, with Blot alongside?
 *
 * ⚠️ THE SECOND OPTION IS NOT A LESSER ONE, AND THE COPY MUST NOT IMPLY IT IS.
 * It exists for the advertiser who has run campaigns in Ads Manager and does
 * not yet want to hand the whole thing over. Framing it as "the manual fallback"
 * would tell exactly that person they picked the wrong product. Both options end
 * in the same draft, on the same screen, with Blot in the same chat.
 */
const METHODS = [
  {
    key: "blot",
    label: "Blot builds it",
    detail: {
      heading: "Blot builds it",
      body: "You talk it through with Blot in chat — what you're selling, what it's worth, who it's for. Blot picks the objective, sizes the budget, sets the targeting, and writes the ads, explaining each call as it goes. You get a finished draft to review, edit, and launch.",
      goodFor: ["Fastest to a draft", "Strategy decided for you", "Every choice explained"],
    },
  },
  {
    key: "manual",
    label: "You build it, Blot helps",
    detail: {
      heading: "You build it, Blot helps",
      body: "You fill in the campaign, ad sets, and ads yourself, the way you would in Ads Manager. Blot sits in the chat with your product, brand, and numbers already loaded — ask what to pick, get a recommendation, or hand it the rest to finish. It can see the form as you fill it in.",
      goodFor: ["Familiar if you've used Ads Manager", "You decide every setting", "Blot on hand for any of it"],
    },
  },
];

export default function MethodChoiceModal({ isOpen, value, onChange, onCancel, onContinue }) {
  return (
    <ChoiceModal
      isOpen={isOpen}
      title="How do you want to create the campaign?"
      options={METHODS}
      value={value}
      onChange={onChange}
      onCancel={onCancel}
      onContinue={onContinue}
      detailPlaceholder="Pick one to see how it works. You can switch later by starting over."
    />
  );
}
