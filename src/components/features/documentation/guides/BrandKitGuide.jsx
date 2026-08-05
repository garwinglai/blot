import { Guide, GuideSection, Steps, Callout, Shot, PanelLink } from "../components";

export default function BrandKitGuide() {
  return (
    <Guide
      title="Brand Kit"
      intro="Where Blot keeps what it knows about your business. Every ad it writes starts here."
    >
      <GuideSection id="setup" title="Setting it up">
        <p>
          Paste your website and Blot reads it, then fills in what it found. It
          runs automatically when you sign up, and you can re-run it any time
          from the <PanelLink panel="brandkit">Brand Kit panel</PanelLink>.
        </p>
        <Shot
          src="/docs/brandkit-url.jpg"
          alt="The Share your website URL box at the top of the Brand Kit panel with an Analyze button"
          caption="Paste your site and hit Analyze. Re-run it any time your site changes."
        />
        <Shot
          src="/docs/brandkit.jpg"
          alt="The Brand Kit panel with Business, Brand, Creative Voice and Customers tabs"
          caption="Four tabs of what it found. Business is the one worth checking."
        />
      </GuideSection>

      <GuideSection id="expect" title="What to expect">
        <Steps
          items={[
            "What you sell and who buys it, in plain words.",
            "Your voice, and lines you already use.",
            "Colors, logos, and type pulled from your site.",
            "Claims you can and cannot make.",
          ]}
        />
        <p>
          Websites are often vague about what the product actually is. If the
          description is fuzzy, fix that one field. It shapes every audience,
          angle, and headline downstream.
        </p>
      </GuideSection>

      <Callout>
        Changes apply to the next ads Blot makes. Nothing already live is
        touched.
      </Callout>
    </Guide>
  );
}
