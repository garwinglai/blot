import { Guide, GuideSection, Callout, PromptCard } from "../components";

export default function PromptingGuide() {
  return (
    <Guide
      title="Prompting"
      intro="Blot already knows marketing, so you do not need a clever prompt. Say what you want and it asks for the rest."
    >
      <GuideSection id="short" title="Short prompts are fine">
        <p>
          Both of these work. The first saves a round of questions, the second
          gets you there anyway.
        </p>
        <PromptCard
          good="Run ads for my pee pads, $50 a day, aiming at sales."
          weak="Make me some ads."
        />
        <p>
          When something is missing that actually changes the plan, Blot asks for
          it rather than guessing.
        </p>
      </GuideSection>

      <GuideSection id="images" title="Image prompts are the opposite">
        <p>
          Here simple usually beats detailed. Blot writes the full image brief
          from your product and brand, and a short instruction leaves it room to
          use that.
        </p>
        <PromptCard
          good="An ad for this, bright and clean, aimed at new puppy owners."
          weak="Ultra photorealistic 85mm shot, golden hour rim lighting, shallow depth of field, product centered at 40% frame height."
        />
        <p>
          Steering hard is worth trying when you have a specific look in mind. It
          lands sometimes and fights the model other times.
        </p>
      </GuideSection>

      <Callout>
        Push back in plain language. Too expensive, wrong audience, try a
        different hook. Blot reworks it and tells you what it thinks.
      </Callout>
    </Guide>
  );
}
