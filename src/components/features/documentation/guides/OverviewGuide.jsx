import { Guide, GuideSection, Callout } from "../components";

export default function OverviewGuide() {
  return (
    <Guide
      title="Getting the best out of Blot"
      intro="Blot is your creative strategist and media buyer. You talk to it in plain language, it does the agency work, and nothing goes live until you approve it. This page shows you how to get sharp results fast."
    >
      <GuideSection title="How Blot works">
        <p>
          Everything happens in chat. You describe what you want, Blot asks a few
          questions, then builds a plan you can review and change before anything
          spends money. Think of it as briefing a senior marketer, not filling out
          a form.
        </p>
        <p>
          You stay in control at every step. Blot never launches a campaign, moves
          budget, changes targeting, or turns anything off without your say-so.
        </p>
      </GuideSection>

      <GuideSection title="The one rule of prompting Blot">
        <p>
          Give it context, not commands. Blot makes better calls when it knows your
          product, your margins, and what a customer is worth to you. The more of
          the real picture it has, the better its strategy, budget, and creative
          decisions get.
        </p>
      </GuideSection>

      <Callout>
        Short on what to say? Just tell Blot your goal and your product, and it
        will ask for the rest. You never have to know the marketing terms.
      </Callout>

      <GuideSection title="Where to start">
        <p>
          New here: set up your Brand Kit and connect Meta first, then create your
          first campaign. Already running ads: skip to Analyze campaigns to see what
          Blot recommends. Each guide on the left is a two-minute read.
        </p>
      </GuideSection>
    </Guide>
  );
}
