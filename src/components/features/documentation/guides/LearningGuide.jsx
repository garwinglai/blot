import { Guide, GuideSection, Callout, GuideLink } from "../components";

export default function LearningGuide() {
  return (
    <Guide
      title="How Blot learns"
      intro="The more you run, the better the plans get. Blot builds on your own results instead of starting fresh each time."
    >
      <GuideSection id="start" title="At the start: benchmarks">
        <p>
          With no history to go on, Blot researches what good looks like in your
          industry: what a click, a lead, or a sale typically costs, and what
          conversion rates are normal. Those numbers come with sources, and Blot
          tells you when it could not find solid ones rather than inventing them.
        </p>
      </GuideSection>

      <GuideSection id="later" title="After a few campaigns: your data">
        <p>
          Once you have run ads, Blot reads your own results back. Every{" "}
          <GuideLink to="analyze">analysis</GuideLink> records what happened,
          and campaigns for the same product and the same goal build on that.
        </p>
        <p>
          It learns which angles converted, what a sale actually costs you, which
          audiences went nowhere, and which creative held up longest. Your
          numbers beat any benchmark.
        </p>
      </GuideSection>

      <Callout>
        This is why running the analysis matters. It is how a result becomes
        something Blot can use next time.
      </Callout>
    </Guide>
  );
}
