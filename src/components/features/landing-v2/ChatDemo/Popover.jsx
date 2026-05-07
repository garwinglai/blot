const POPOVER_CONFIG = {
  product: {
    content: (
      <>
        Reference a product from your store.
        <br />
        <br />
        Use <span className="text-grape">@Product</span> to point Blot at a specific product
        when running, scaling, or analyzing campaigns.
      </>
    ),
  },
  asset: {
    content: (
      <>
        Reference your own brand assets.
        <br />
        <br />
        Use <span className="text-apricot">#Asset</span> to bring in logos, palettes, or
        existing creative for Blot to work with.
      </>
    ),
  },
  integration: {
    content: (
      <>
        Connect your favorite tools and platforms.
        <br />
        <br />
        Use <span className="nav-glow-text">/Integration</span> to sync with Meta, Shopify,
        Canva, and more.
      </>
    ),
  },
};

export default function Popover({ type }) {
  const config = POPOVER_CONFIG[type];
  if (!config) return null;

  return (
    <div className="absolute bottom-full mb-2 left-0 bg-paper border border-silver/30 rounded-lg shadow-sm px-4 py-3 w-64 z-30">
      <p className="text-sm text-ink leading-relaxed">{config.content}</p>
    </div>
  );
}
