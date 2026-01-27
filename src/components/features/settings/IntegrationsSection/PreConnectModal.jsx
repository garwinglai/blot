"use client";

/**
 * Pre-connect modal that explains requirements before OAuth starts
 * Helps guide users who may not have Facebook or Business accounts
 */
export default function PreConnectModal({ integration, onContinue, onClose }) {
  if (!integration?.preConnectInfo) return null;

  const { title, description, requirements } = integration.preConnectInfo;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6">
        <Header title={title} onClose={onClose} />
        
        <p className="text-sm text-slate mb-5">{description}</p>

        <RequirementsList requirements={requirements} />

        <Actions integrationName={integration.name} onContinue={onContinue} onClose={onClose} />
      </div>
    </div>
  );
}

function Header({ title, onClose }) {
  return (
    <div className="flex items-start justify-between mb-4">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <button onClick={onClose} className="p-1 text-slate hover:text-ink">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function RequirementsList({ requirements }) {
  return (
    <div className="space-y-4 mb-6">
      {requirements.map((req, index) => (
        <div key={index} className="flex gap-3">
          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-plum/10 text-plum text-sm font-medium flex items-center justify-center">
            {index + 1}
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-medium text-ink">{req.title}</h3>
            <p className="text-xs text-slate mt-0.5">{req.description}</p>
            {req.link && (
              <a
                href={req.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-plum hover:underline mt-1"
              >
                {req.linkText}
                <ExternalLinkIcon />
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function Actions({ integrationName, onContinue, onClose }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={onContinue}
        className="w-full px-4 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium"
      >
        I have these — Connect {integrationName}
      </button>
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        I'll set this up first
      </button>
    </div>
  );
}

function ExternalLinkIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  );
}
