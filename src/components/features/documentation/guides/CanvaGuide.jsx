import { Guide, GuideSection, Callout, GuideLink, PanelLink } from "../components";

export default function CanvaGuide() {
  return (
    <Guide
      title="Canva"
      intro="Optional. Brings designs you already made into Blot so they can be used as ads."
    >
      <GuideSection id="connect" title="Connecting">
        <p>
          Open <PanelLink panel="settings" tab="integrations">Integrations</PanelLink>{" "}
          and connect Canva, then pick what to bring across.
        </p>
      </GuideSection>

      <GuideSection id="expect" title="What to expect">
        <p>
          Imported designs land in your{" "}
          <PanelLink panel="assets">assets</PanelLink>, alongside your uploads
          and anything Blot generated. From there they behave like any other
          image: reference one with{" "}
          <GuideLink to="image-key">the # key</GuideLink>, run it as an ad
          exactly as it is, or ask Blot to build variations of it.
        </p>
      </GuideSection>

      <Callout>
        A finished Canva ad can go straight into a campaign. Say to use it as is
        and Blot writes the copy around it instead of generating a new image.
      </Callout>
    </Guide>
  );
}
