import { Guide, GuideSection, Bullets, Callout, PromptCard, GuideLink } from "../components";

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

      <GuideSection id="text-to-image" title="Text to image">
        <p>
          The exception is an image built from nothing, with no product photo and
          no reference to work from. There the model has nothing to anchor to, so
          a full sentence describing the scene beats a pile of keywords.
        </p>
        <PromptCard
          good="A ceramic mug of black coffee on a sunlit kitchen counter, morning light from the left, a plant blurred behind it, shot from just above the rim."
          weak="coffee mug, cinematic, 8k, ultra detailed, professional, trending"
        />
        <Bullets
          label="What actually helps"
          items={[
            "One subject. Two things competing for the frame gets you neither.",
            <>Put the words you want printed in quotes: an ad that says <em>&quot;Sleep through the night&quot;</em> across the top.</>,
            "Say where it goes. A square feed post and a vertical story crop differently.",
            "Describe light and mood in plain words, like soft morning light or harsh studio flash. Camera specs and render jargon do less than they look like they do.",
          ]}
        />
        <p>
          It invents something new every run, so once one comes back right, keep
          working from that image rather than asking again. See{" "}
          <GuideLink to="image-generation" section="text-to-image">
            Image generation
          </GuideLink>.
        </p>
      </GuideSection>

      <Callout>
        Push back in plain language. Too expensive, wrong audience, try a
        different hook. Blot reworks it and tells you what it thinks.
      </Callout>
    </Guide>
  );
}
