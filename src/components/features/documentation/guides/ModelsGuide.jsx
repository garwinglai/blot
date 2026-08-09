import { Guide, GuideSection, Steps, Callout, Shot, GuideLink } from "../components";

export default function ModelsGuide() {
  return (
    <Guide
      title="AI models"
      intro="Three settings sit under the chat box: chat, image, and video. Everyone starts on Auto."
    >
      <GuideSection id="auto" title="What Auto does">
        <p>
          Auto picks the best model for the job in front of it, not the cheapest.
          It first rules out anything that cannot do the task, then takes the
          strongest of what is left.
        </p>
        <Shot
          src="/docs/models.jpg"
          size="sm"
          alt="The AI model selector showing chat, image and video categories"
          caption="Leave it on Auto unless you want a specific look."
        />
      </GuideSection>

      <GuideSection id="chat" title="Chat models">
        <Steps
          items={[
            "Claude. The default. Strongest at strategy and at using Blot's tools.",
            "GPT-5.2. A good second opinion when you want a plan thought through differently.",
            "Gemini. The only one that can watch a video you share. Cheapest of the three.",
          ]}
        />
      </GuideSection>

      <GuideSection id="image" title="Image models">
        <Steps
          items={[
            "Nano Banana. The default. Handles product photos and is the only one that renders text on the image reliably.",
            "Flux Kontext. Highest fidelity on a single product shot. Takes fewer reference images and cannot do in-image text.",
            "Seedream. The cheap one. Good for exploring ideas fast, weaker on text and fine product detail.",
          ]}
        />
      </GuideSection>

      <GuideSection id="video" title="Video models">
        <Steps
          items={[
            "Seedance. The default, built for short vertical clips.",
            "Kling. More cinematic motion.",
            "Veo. Best realism, but it refuses ordinary product scenes more often.",
          ]}
        />
      </GuideSection>

      <Callout>
        The dollar signs beside each model are its relative cost. A cheaper model
        spends fewer credits, and that saving is yours. See{" "}
        <GuideLink to="credits">how credits work</GuideLink>.
      </Callout>
    </Guide>
  );
}
