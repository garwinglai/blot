import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/outline";

export default function IntegrationCard({ integration, isConnected, onConnect, onDisconnect }) {
  return (
    <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6 hover:border-primary/30 hover:bg-white/80 transition-all duration-300">
      <div className="flex items-center gap-3 mb-4">
        <img
          src={integration.logo}
          alt={integration.name}
          className="w-12 h-12 object-contain"
        />
        <div>
          <h3 className="text-lg font-light text-bg-dark">
            {integration.name}
          </h3>
          {isConnected ? (
            <div className="flex items-center gap-1 text-accent">
              <CheckCircleIcon className="w-4 h-4" />
              <span className="text-sm font-light">Connected</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-neutral-dark/50">
              <XCircleIcon className="w-4 h-4" />
              <span className="text-sm font-light">Not Connected</span>
            </div>
          )}
        </div>
      </div>
      {isConnected ? (
        <div className="flex gap-2">
          <button className="flex-1 px-4 py-3 bg-accent/10 text-accent rounded-2xl font-light text-sm border border-accent/20 cursor-default">
            Active
          </button>
          <button
            onClick={() => onDisconnect(integration.id)}
            className="px-4 py-3 bg-white/80 text-brand-red rounded-2xl font-light text-sm border border-brand-red/20 hover:bg-brand-red/10 transition-all duration-300"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <button
          onClick={() => onConnect(integration.id)}
          className="w-full px-4 py-3 bg-primary text-white rounded-2xl font-light text-sm hover:bg-primary-light transition-all duration-300"
        >
          Connect {integration.name}
        </button>
      )}
    </div>
  );
}
