const POPOVER_CONFIG = {
  attach: {
    content: "Attach your own assets or let Blot generate them",
  },
  branding: {
    content: "Define your brand style and Blot applies it everywhere",
  },
  model: {
    content: "Powered by top AI models trained on marketing",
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
