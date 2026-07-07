import { Guide, GuideSection, Callout, PromptCard } from "../components";

export default function AnalyzeCampaignsGuide() {
  return (
    <Guide
      title="Analyze campaigns"
      intro="Once a campaign is live, Blot reads the numbers and tells you what to do next — scale it, kill it, refresh the creative, or leave it to keep learning. You get a media buyer's read, not a wall of metrics."
    >
      <GuideSection title="How to get an analysis">
        <p>
          Open the campaign and ask Blot how it's doing, or start a chat pinned to
          that campaign. Blot looks at spend, results, cost per result, and the
          landing page, then gives you a plain read with a clear recommendation.
        </p>
        <PromptCard
          good="How is the sleep supplement campaign doing? Should I keep spending on it?"
          weak="Show me the stats."
        />
      </GuideSection>

      <GuideSection title="What the read tells you">
        <p>
          Blot starts from your break-even math, not vanity numbers. A low cost per
          click means nothing if you're losing money per sale. It tells you whether
          the campaign is actually profitable, what's working, what's dragging, and
          the one move it would make next — with the reasoning behind it.
        </p>
      </GuideSection>

      <GuideSection title="Give it time before judging">
        <p>
          New campaigns spend the first few days learning. Ask for a read early to
          catch anything badly broken, but don't kill something on day two for a
          high cost per sale. Blot will tell you when there's enough data to trust
          the numbers.
        </p>
      </GuideSection>

      <Callout>
        Disagree with a recommendation? Say so and ask why. Blot will show its math
        and adjust if you know something it doesn't, like a better close rate on
        the leads it's bringing in.
      </Callout>
    </Guide>
  );
}
