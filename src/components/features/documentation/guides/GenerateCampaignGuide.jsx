import { Guide, GuideSection, Steps, Callout, PromptCard } from "../components";

export default function GenerateCampaignGuide() {
  return (
    <Guide
      title="Generate a campaign"
      intro="A campaign is a full plan: who to target, how much to spend, which products to push, and the ads themselves. You start it with one message and shape it from there."
    >
      <GuideSection title="What to have ready">
        <p>
          Blot can work with very little, but these five things make the plan sharp
          from the first draft:
        </p>
        <Steps
          items={[
            "Your goal — sales, leads, or awareness.",
            "A monthly or total budget you're comfortable spending.",
            "The product or offer you want to advertise, with a landing page link.",
            "Your rough profit margin, so Blot can tell if a sale is worth it.",
            "Anything a customer is worth to you over time, if you know it.",
          ]}
        />
      </GuideSection>

      <GuideSection title="How to start it">
        <p>
          Open a new chat and describe the outcome you want. Blot asks a few quick
          questions, then drafts the plan. Lead with the goal and the product.
        </p>
        <PromptCard
          good="I sell a $79 magnesium sleep supplement. I want more sales, about $1,500 a month to start. Margin is roughly 60%. Landing page is example.com/sleep."
          weak="Make me some ads."
        />
      </GuideSection>

      <GuideSection title="Shaping the draft">
        <p>
          The first plan is a starting point, not a final answer. Push back in plain
          language and Blot will rework it: "make the audience broader," "put more
          budget on the bestseller," "start smaller and scale if it works." When it
          looks right, approve it and Blot pushes it to Meta.
        </p>
      </GuideSection>

      <Callout>
        Not sure about budget or targeting? Ask Blot to recommend and explain why.
        It will give you its reasoning so you can decide, not just a number.
      </Callout>
    </Guide>
  );
}
