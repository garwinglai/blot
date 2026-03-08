import IntegrationCard from "./IntegrationCard";

const colsClass = { 2: "grid-cols-2", 3: "grid-cols-3" };

export default function IntegrationGroup({ title, items, handlers, states, cols = 2 }) {
  if (!items.length) return null;

  return (
    <div className="mb-6">
      <p className="text-xs text-slate mb-3 uppercase tracking-wide">{title}</p>
      <div className={`grid ${colsClass[cols] || "grid-cols-2"} gap-3`}>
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
