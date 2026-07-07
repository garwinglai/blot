import { Guide, GuideSection, Steps, Callout } from "../components";

export default function BrandKitGuide() {
  return (
    <Guide
      title="Set up your Brand Kit"
      intro="The Brand Kit is what Blot pulls from every time it writes copy or makes an image. Fill it in once and every ad it generates comes out on-brand instead of generic."
    >
      <GuideSection title="What goes in it">
        <Steps
          items={[
            "Your logo and brand colors — used across every creative.",
            "A short description of what you sell and who it's for.",
            "The voice you want — plain and warm, bold and punchy, premium and quiet.",
            "Real product photos and any past ads that performed well.",
            "Claims you can and can't make, so Blot stays on the right side of policy.",
          ]}
        />
      </GuideSection>

      <GuideSection title="Think of it as raw material, not a rulebook">
        <p>
          You don't need a locked-down brand guide. The Brand Kit is feedstock for
          creative, not a rigid persona. Give Blot honest, specific inputs — a few
          strong product photos beat a long paragraph of adjectives every time.
        </p>
      </GuideSection>

      <GuideSection title="Where to find it">
        <p>
          Open the Brand Kit panel from the sidebar. You can edit it any time, and
          changes flow into the next ads Blot creates. Update it whenever your
          product, offer, or look changes.
        </p>
      </GuideSection>

      <Callout>
        The single biggest lever on creative quality is uploading real product
        photos. Blot builds better ads around your actual images than around
        anything generated from scratch.
      </Callout>
    </Guide>
  );
}
