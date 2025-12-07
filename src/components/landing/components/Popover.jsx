const POPOVER_CONFIG = {
  attach: {
    content: (
      <>
        Attach your own assets or let Blot generate them.
        <br />
        <br />
        Use <span className="text-plum">@&#123;Asset&#125;</span> to reference an asset in the chat to incorporate it.
      </>
    ),
  },
  branding: {
    content: (
      <>
        Define your brand style and Blot applies it everywhere.
        <br />
        <br />
        Use <span className="text-plum">#&#123;Branding&#125;</span> to emphasize a certain aspect of your branding.
      </>
    ),
  },
  model: {
    content: "Blot works with a selection of leading AI models to provide the best experiences.",
  },
};

export default function Popover({ type }) {
  const config = POPOVER_CONFIG[type];

  return (
    <div className="absolute bottom-full mb-2 left-0 bg-paper border border-sketch/30 rounded-lg shadow-sm px-4 py-3 w-64 z-10">
      <p className="text-sm text-ink leading-relaxed">
        {config.content}
      </p>
    </div>
  );
}
