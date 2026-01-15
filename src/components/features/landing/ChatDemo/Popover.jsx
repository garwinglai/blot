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
  integration: {
    content: (
      <>
        Connect your favorite tools and platforms.
        <br />
        <br />
        Use <span className="nav-glow-text">/Integration</span> to sync with Figma, Google, Meta,
        and more.
      </>
    ),
  },
};

export default function Popover({ type }) {
  const config = POPOVER_CONFIG[type];

  if (!config) return null;

  return (
    <div
      className="absolute bottom-full mb-2 left-0 bg-paper border border-silver/30 rounded-lg shadow-sm px-4 py-3 w-64 z-30"
    >
      <p className="text-sm text-ink leading-relaxed">{config.content}</p>
    </div>
  );
}
