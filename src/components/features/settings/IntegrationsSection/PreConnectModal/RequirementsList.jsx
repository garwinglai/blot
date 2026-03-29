"use client";

export default function RequirementsList({ requirements }) {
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
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
