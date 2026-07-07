import { Guide, GuideSection, Steps, Callout, PromptCard } from "../components";

export default function GenerateAdsGuide() {
  return (
    <Guide
      title="Generate ads that convert"
      intro="This is where most of the quality lives. Blot writes the copy and builds the images, but the references and direction you give it decide whether the ads look like your brand or like generic stock. Here's how to get your best results."
    >
      <GuideSection title="Always give it references">
        <p>
          Blot builds far better ads around your real photos than around images made
          from nothing. Upload actual product shots, a lifestyle photo, or a past ad
          that worked. It uses them as the visual anchor and keeps your product
          looking exactly like itself.
        </p>
        <Steps
          items={[
            "Upload 2 to 4 clear product photos in the chat or Brand Kit.",
            "Add a reference ad or screenshot if you have a look you like.",
            "Tell Blot the angle — the reason someone should buy right now.",
            "Let it draft, then refine the ones you want to keep.",
          ]}
        />
      </GuideSection>

      <GuideSection title="Direct the angle, not the pixels">
        <p>
          Describe the message and the feeling, and let Blot handle layout, framing,
          and text placement — that's the deterministic part it's good at. Your job
          is the idea: what makes this product worth buying.
        </p>
        <PromptCard
          good="Make 3 ads for the sleep supplement. Angle: fall asleep without the grogginess of melatonin. Use my product photos, calm and premium, copy that leads with the benefit."
          weak="Make it pop and put the logo bigger."
        />
      </GuideSection>

      <GuideSection title="Iterate on the winners">
        <p>
          You'll like some drafts more than others. Keep the strong ones and tell
          Blot what to change on the rest: a different hook, a brighter background,
          the price on or off. Refining beats regenerating from scratch — you keep
          what's working and fix only what isn't.
        </p>
      </GuideSection>

      <Callout>
        The fastest path to great ads: real product photos in, a clear angle stated,
        and specific feedback on the drafts. Vague prompts get vague ads.
      </Callout>
    </Guide>
  );
}
