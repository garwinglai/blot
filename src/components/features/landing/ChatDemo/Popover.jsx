const POPOVER_CONFIG = {
  attach: {
    content: (
      <>
        Attach your own assets or let Blot generate them.
        <br />
        <br />
        Use <span className="text-plum">@Asset</span> to reference an asset in the chat to
        incorporate it.
      </>
    ),
  },
  branding: {
    content: (
      <>
        Define your brand style and Blot applies it everywhere.
        <br />
        <br />
        Use <span className="text-plum">#Branding</span> to emphasize a certain aspect of your
        branding.
      </>
    ),
  },
  model: {
    content: (
      <>
        Blot leverages a range of leading AI models from OpenAI, Anthropic, and more.
        <br />
        <br />
        In-house models are also currently in development for bespoke use cases.
      </>
    ),
  },
};

export default function Popover({ type }) {
  const config = POPOVER_CONFIG[type];

  // Model popover should right-align to avoid bleeding off the right edge
  const positionClass = type === "model" ? "right-0" : "left-0";

  return (
    <div
      className={`absolute bottom-full mb-2 ${positionClass} bg-paper border border-silver/30 rounded-lg shadow-sm px-4 py-3 w-64 z-30`}
    >
      <p className="text-sm text-ink leading-relaxed">{config.content}</p>
    </div>
  );
}
