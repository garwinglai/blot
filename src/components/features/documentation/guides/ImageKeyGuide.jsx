import { Guide, GuideSection, Callout, Shot, GuideLink, PanelLink } from "../components";

export default function ImageKeyGuide() {
  return (
    <Guide
      title="The # key"
      intro="Type # to reference an image you already have, without hunting for the file again."
    >
      <GuideSection id="what" title="What it reaches">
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

      <GuideSection id="use" title="What to do with it">
        <p>
          Reference an image and then say what you want: use it as the ad, build
          something like it, edit it, or animate it. Dragging a file into the
          chat does the same thing for something not saved yet.
        </p>
      </GuideSection>

      <Callout>
        The most common use is copying an ad. See{" "}
        <GuideLink to="ads" section="copy">Create ads</GuideLink>.
      </Callout>
    </Guide>
  );
}
