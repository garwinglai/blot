import { Guide, GuideSection, Steps, Callout, Shot, PanelLink } from "../components";

export default function EditImagesGuide() {
  return (
    <Guide
      title="Edit images"
      intro="Canvas fine-tunes one image. Describe the change you want, use a quick edit, or move things yourself. When a generated ad comes back close but not right, this is how you close the gap: change one piece at a time until it is what you pictured, instead of regenerating and hoping for a better roll."
    >
      <GuideSection id="open" title="How to access edit canvas">
        <Steps
          items={[
            <>From your <PanelLink panel="assets">assets</PanelLink>, open an image and click Edit.</>,
            "From chat, click Edit on an image Blot just made.",
            "From a campaign plan, click Edit on any ad in the Ads step.",
          ]}
        />
        <Shot
          src="/docs/canvas.jpg"
          alt="The Canvas editor with an ad open, tools along the top and the AI edit panel on the right"
          caption="Manual tools along the top, the AI edit panel on the right."
        />
      </GuideSection>

      <GuideSection id="ai" title="Using AI to edit images">
        <p>
          Type what you want in the box and hit Apply edit. One change at a time
          lands best, and quote any text exactly as it should appear.
        </p>
        <p>
          Quick edits handle the common ones in a click: remove the background,
          make it brighter, fix the lighting, change a color, or resize to 4:5
          for feeds.
        </p>
        <Shot
          src="/docs/canvas-ai.jpg"
          alt="The AI edit box with the Apply edit button and the quick edit chips"
          caption="Type the change, or take a quick edit."
          size="sm"
        />
      </GuideSection>

      <GuideSection id="manual" title="Overlay text and shapes">
        <p>
          Crop, add text, and drop in shapes from the toolbar, with undo and redo
          for anything you change your mind about. Faster than describing it when
          you just need something moved.
        </p>
      </GuideSection>

      <Callout>
        Canvas is for one image. For a fresh set of ads or a different concept,
        go back to chat.
      </Callout>
    </Guide>
  );
}
