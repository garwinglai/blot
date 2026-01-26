import IntegrationCard from "./IntegrationCard";

export default function IntegrationGroup({ title, items, handlers, states }) {
  if (!items.length) return null;

  return (
    <div className="mb-6">
      <p className="text-xs text-slate mb-3 uppercase tracking-wide">{title}</p>
      <div className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <IntegrationCard
            key={item.id}
            integration={item}
            handlers={handlers}
            syncing={states.syncing?.[item.id]}
            connecting={states.connecting?.[item.id]}
            disconnecting={states.disconnecting?.[item.id]}
          />
        ))}
      </div>
    </div>
  );
}
