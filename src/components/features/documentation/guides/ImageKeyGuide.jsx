import { Guide, GuideSection, Bullets, Callout, Shot, GuideLink, PanelLink } from "../components";

export default function ImageKeyGuide() {
  return (
    <Guide
      title="The # key"
      intro="Type # to reference an image you already have, without hunting for the file again."
    >
      <GuideSection id="what" title="Reference an asset">
        <p>
          Everything in your{" "}
          <PanelLink panel="assets">assets</PanelLink>: photos you uploaded,
          images Blot generated, and competitor ads you saved from{" "}
          <GuideLink to="research">research</GuideLink>.
        </p>
        <Shot
          src="/docs/chat-hash.jpg"
          alt="The image menu open after typing # in the chat box"
          caption="Pick an image and it joins the conversation."
        />
        <Shot
          src="/docs/assets.jpg"
          alt="The Assets panel showing uploaded and generated images"
          caption="The same library, browsable in the Assets panel."
        />
      </GuideSection>

      <GuideSection id="use" title="Use cases">
        <Bullets
          items={[
            "Reference image. An ad or a look you want the new one built in the shape of. Blot copies the layout and the feel, never the text or the logos.",
            "Product image. A photo of the thing you sell that is not in your catalog yet. Blot builds the scene around it and leaves the product alone.",
            <>
              Image to image. Start from an image you already have and change it:
              a new background, a fix, a crop for another placement, or motion.
              See <GuideLink to="image-generation" section="image-to-image">Image generation</GuideLink>.
            </>,
          ]}
        />
        <p>
          Dragging a file into the chat does the same thing for something you
          have not saved yet.
        </p>
      </GuideSection>

      <Callout>
        The most common use is copying an ad. See{" "}
        <GuideLink to="ads" section="copy">Create ads</GuideLink>.
      </Callout>
    </Guide>
  );
}
