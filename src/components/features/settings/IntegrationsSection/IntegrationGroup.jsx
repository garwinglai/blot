import IntegrationCard from "./IntegrationCard";

// auto-fill/minmax reflows the cards to fit whatever width the group has —
// works the same in the narrow Settings panel and on the full settings page,
// with no container-query context needed. `cols` sets the target card min-width
// (a "3-up" group packs tighter than a "2-up" group) but columns still collapse
// to 1 on narrow widths instead of overflowing.
const colTemplate = {
  2: "[grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]",
  3: "[grid-template-columns:repeat(auto-fill,minmax(120px,1fr))]",
};

export default function IntegrationGroup({ title, items, handlers, states, cols = 2 }) {
  if (!items.length) return null;

  return (
    <div className="mb-6">
      <p className="text-xs text-slate mb-3 uppercase tracking-wide">{title}</p>
      <div className={`grid ${colTemplate[cols] || colTemplate[2]} gap-3`}>
        {items.map((item) => (
          <IntegrationCard
            key={item.id}
            integration={item}
            handlers={handlers}
            connecting={states.connecting?.[item.id]}
            disconnecting={states.disconnecting?.[item.id]}
          />
        ))}
      </div>
    </div>
  );
}
