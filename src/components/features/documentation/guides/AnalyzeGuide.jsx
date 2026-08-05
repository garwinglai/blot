import { Guide, GuideSection, ActionKey, Steps, Callout, Shot, GuideLink } from "../components";

export default function AnalyzeGuide() {
  return (
    <Guide
      title="Analyze a campaign"
      intro="Blot reads a live campaign like a media buyer and tells you what to do next. Needs your Meta account connected."
    >
      <GuideSection id="run" title="Analyze a campaign">
        <p>Ask in chat, and name the campaign if you have more than one.</p>
        <Shot
          src="/docs/analyze-chat.jpg"
          alt="Asking Blot in chat to analyze a Meta campaign"
          caption="Or open the campaign from the Ads panel and hit Analyze."
        />
      </GuideSection>

      <GuideSection id="read" title="Reading an analysis">
        <p>
          Blot provides an analysis summary on the left side, and recommendations and actions on the
          right side.
        </p>
        <Shot
          src="/docs/analyze-report.jpg"
          alt="An analysis showing Blot's read with the profit verdict"
          caption="The read, with your break-even and what you actually paid."
        />
        <p>
          Then the funnel, stage by stage, each one measured against what is normal for your
          industry. This is where a problem gets located.
        </p>
        <Shot
          src="/docs/analyze-funnel.jpg"
          alt="The funnel table showing click rate, landing page rate, lead rate and CPM against benchmarks"
          caption="A strong row is working. A weak row is where the money leaks."
        />
      </GuideSection>

      <GuideSection id="recs" title="Blot's recommendations">
        <p>The moves Blot would make, most important first.</p>
        <Shot
          src="/docs/analyze-rec.jpg"
          alt="A recommendation card with Next, Not now and Ask Blot"
          caption="Each card says what to do and why it matters."
          size="sm"
        />
        <ActionKey
          items={[
            { label: "Next", variant: "primary", text: "Opens the chat to work through it. Nothing changes on Meta yet." },
            { label: "Ask Blot", variant: "ask", text: "Ask a question about it first." },
            { label: "Not now", variant: "quiet", text: "Clears it from your list. Ask later and Blot puts it back." },
          ]}
        />
        <p>Before Blot takes an action, you get to approve it first.</p>
      </GuideSection>

      <GuideSection id="when" title="Analysis schedule">
        <p>
          Deep analysis only runs when you ask for it. That way you spend credits
          on the reads you actually want.
        </p>
        <p>Blot does watch in the background for the critical things:</p>
        <Steps
          items={[
            "Your ads clear Meta review, or one gets rejected.",
            "A campaign stops spending.",
            "A campaign keeps spending without converting.",
            "Your Meta connection expires or the ad account gets restricted.",
          ]}
        />
        <p>
          Those reach you as notifications. Everything else waits for your click.
        </p>
      </GuideSection>

      <Callout>
        Blot only sees what Meta reports. If your leads close at a rate Meta cannot know, tell it,
        then hit Reanalyze. See <GuideLink to="learning">How Blot learns</GuideLink>.
      </Callout>
    </Guide>
  );
}
