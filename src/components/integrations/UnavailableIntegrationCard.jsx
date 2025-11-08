import { XCircleIcon } from "@heroicons/react/24/outline";

export default function UnavailableIntegrationCard({ integration }) {
  return (
    <div className="bg-white/40 rounded-2xl border border-neutral-dark/10 p-6 opacity-75">
      <div className="flex items-center gap-3">
        <img
          src={integration.logo}
          alt={integration.name}
          className="w-12 h-12 object-contain"
        />
        <div>
          <h3 className="text-lg font-light text-bg-dark">
            {integration.name}
          </h3>
          <div className="flex items-center gap-1 text-neutral-dark/50">
            <XCircleIcon className="w-4 h-4" />
            <span className="text-sm font-light">Not Connected</span>
          </div>
        </div>
      </div>
    </div>
  );
}
