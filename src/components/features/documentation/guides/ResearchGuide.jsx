import { Guide, GuideSection, Steps, Shot, GuideLink } from "../components";

export default function ResearchGuide() {
  return (
    <Guide
      title="Competitor research"
      intro="Ask Blot to find the ads your competitors are running on Facebook and Instagram. They come back in the Research panel."
    >
      <GuideSection id="ask" title="Research in chat">
        <p>
          Name the product or category, not a long description. Blot searches
          Meta&apos;s public ad library and opens the panel with what it finds.
        </p>
        <Shot
          src="/docs/research-chat.jpg"
          alt="Asking Blot in chat to find competitor ads for pee pads"
          caption="Two or three words works best. Long phrases return nothing."
        />
        <Shot
          src="/docs/research.jpg"
          alt="The Research panel showing competitor ads"
          caption="Research panel opens. Bookmark the ones worth keeping. Saved ads stay in the panel."
        />
      </GuideSection>

      <GuideSection id="read" title="Example ad">
        <Shot
          src="/docs/research-ad.jpg"
          alt="A single competitor ad card in the Research panel"
          // caption="Platform, how long it has run, and the live ad itself."
          size="sm"
        />
        <Steps
          items={[
            "The icon shows where it runs: Facebook, Instagram, or both.",
            "The run time is the useful signal. Meta publishes no spend or click data for anyone.",
            "An ad running for months is almost certainly profitable. Nobody pays to keep a loser alive.",
            "Look for the pattern, not the picture. What promise leads, what objection it answers.",
          ]}
        />
      </GuideSection>

      <GuideSection id="copy" title="Copy the ad for your business">
        <p>
          Drag a saved ad into the chat with a photo of your product and Blot
          rebuilds it around you. Full steps in{" "}
          <GuideLink to="ads" section="copy">Create ads</GuideLink>.
        </p>
      </GuideSection>
    </Guide>
  );
}
