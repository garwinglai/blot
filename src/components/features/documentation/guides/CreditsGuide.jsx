import { Guide, GuideSection, Steps, Bullets, Callout, PanelLink } from "../components";
import {
  PLANS,
  TOPUP_MIN_USD,
  TOPUP_MAX_USD,
  TOPUP_PER_CREDIT_USD,
  TOPUP_PRESETS_USD,
} from "@/lib/billing/creditConfig";
import { TRIAL_DAYS } from "@/lib/billing/trial";
import { planCapacity } from "@/lib/billing/planCapacity";

// Numbers come from the billing config, never retyped. A price change should
// never leave the guide quoting a plan we no longer sell.
const n = (v) => v.toLocaleString("en-US");
const light = PLANS.light;
const pro = PLANS.pro;
const lightMonth = planCapacity("light");
const proMonth = planCapacity("pro");

export default function CreditsGuide() {
  return (
    <Guide
      title="How credits work"
      intro="Credits are what Blot spends to do work for you. One balance covers everything: chatting, images, video, research, and analysis."
    >
      <GuideSection id="what" title="What a credit is">
        <p>
          A credit is a unit of AI work. Nothing is charged per seat or per
          campaign. Heavier work spends more credits, lighter work spends fewer,
          and a cheaper model on the same job spends less than an expensive one.
        </p>
        <p>
          You never get billed by surprise. Credits come out of the balance you
          already have, and when it runs out Blot stops and says so rather than
          charging you for more.
        </p>
      </GuideSection>

      <GuideSection id="spends" title="What spends credits">
        <Bullets
          items={[
            // Measured from the ledger at 1 credit = 1 cent of our cost (2026-10-03).
            "Chat. Usually under 20 credits a message. Planning a campaign takes heavier messages, up to about 100.",
            "Ad images. Between 4 and 15 credits an image, depending on which image model made it, plus a few more for writing the ad.",
            "Video. Between 56 and 200 credits for a five second clip, depending on the model. A ten second clip is about double.",
            "Web search. 2 credits a search.",
            "Landing page review. About 10 credits.",
            "Campaign analysis. About 50 to 75 credits for a full read of how a campaign is doing.",
            "Brand import. Blot reads about seven pages of your site and writes up what it found. The reading and the writing both count.",
          ]}
        />
        <p>
          Editing an image, removing a background, and upscaling all spend
          credits too, and all three are cheaper than generating a new image.
        </p>
        <Callout>
          A failed generation is refunded. If an image or video does not come
          back, the credits go straight back into the balance they came from.
        </Callout>
      </GuideSection>

      <GuideSection id="plans" title="What each plan gets you">
        <p>
          Every plan does everything. Same models, same features. The
          difference is how many credits land each month and how many
          campaigns can run at once.
        </p>
        <Steps
          items={[
            // No hardcoded count here on purpose. What the grant buys shifts
            // every time a unit cost moves, and this line has no planCapacity to
            // derive from (free grants no monthly credits, so it returns null).
            // A claim with no number in it cannot go stale.
            `Free for ${TRIAL_DAYS} days. Enough to build a campaign, generate the ads that go with it, and read one analysis. After that, pick a plan.`,
            `${light.label}. $${light.priceUsd} a month for ${n(light.credits)} credits a month, or $${light.semiAnnual.totalUsd} for six months.`,
            `${pro.label}. $${pro.priceUsd} a month for ${n(pro.credits)} credits a month, or $${pro.semiAnnual.totalUsd} for six months.`,
          ]}
        />
        <p>
          Paying for six months up front is the same product at a lower monthly
          price. Credits still land monthly either way, not six months at once.
        </p>
        <p>
          In practice a month of {light.label} runs {lightMonth.campaigns} campaign,
          watched every day, with about {lightMonth.adImages} new ads. {pro.label} runs
          up to {proMonth.campaigns} campaigns with about {proMonth.adImages} new ads.
          It all comes out of one shared balance, so spending less on ads leaves more
          for everything else.
        </p>
      </GuideSection>

      <GuideSection id="buckets" title="Plan credits and purchased credits">
        <p>
          You have two balances, and Blot always spends the one that would expire
          first.
        </p>
        <Steps
          items={[
            "Plan credits. Your monthly allowance. It resets each month rather than stacking up, so a quiet month does not carry forward.",
            "Purchased credits. Anything you topped up, earned, or got at signup. These never expire.",
            "Spending order. Plan credits go first. Purchased credits only get touched once the plan credits are gone.",
          ]}
        />
        <p>
          Purchased credits have their own switch in{" "}
          <PanelLink panel="settings" tab="billing">
            billing settings
          </PanelLink>
          . Leave it on and work keeps going once the plan credits run out. Turn
          it off and Blot stops instead, which is the safer setting if you want a
          hard ceiling on a month.
        </p>
      </GuideSection>

      <GuideSection id="topup" title="Adding credits">
        <p>
          Top-ups are any amount from ${TOPUP_MIN_USD} to ${n(TOPUP_MAX_USD)}, at
          ${TOPUP_PER_CREDIT_USD.toFixed(3)} a credit. They never expire, they are
          not a plan change, and they sit on top of whatever your plan gives you
          each month.
        </p>
        <Steps
          items={[
            <>
              Open{" "}
              <PanelLink panel="settings" tab="billing">
                Settings, then Billing
              </PanelLink>
              .
            </>,
            `Find the Add credits card. Pick ${TOPUP_PRESETS_USD.map((v) => `$${v}`).join(", ")}, or type your own amount.`,
            "Pay. The credits are in your balance as soon as the payment clears.",
          ]}
        />
        <p>
          Adding credits is for subscribers. On the free plan the card is there but
          locked, because a plan is the cheaper way to buy credits. Both plans
          work out below the top-up rate per credit, {pro.label} by the most.
        </p>
      </GuideSection>

      <GuideSection id="balance" title="Checking your balance">
        <p>
          The Usage button in the dock shows both balances: what is left of this
          month&apos;s plan credits, and what is left of your purchased ones. The
          billing tab in{" "}
          <PanelLink panel="settings" tab="billing">
            settings
          </PanelLink>{" "}
          shows the same two numbers plus your reset date.
        </p>
        <p>
          On the free plan there is only one balance to show, so you see a single
          bar. Your signup credits never expire and nothing resets them.
        </p>
      </GuideSection>

      <Callout>
        Plan credits reset every month. Purchased credits never expire. If you
        are close to the end of a month with credits to spare, that is the moment
        to generate.
      </Callout>
    </Guide>
  );
}
