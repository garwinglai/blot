/**
 * CapabilitiesDivider - Horizontal bracket line divider
 * Sits at the boundary between hero and capabilities section
 */
export default function CapabilitiesDivider() {
  return (
    <div className="px-6 relative z-20">
      <div className="max-w-7xl mx-auto">
        {/* Bracket decoration - full horizontal line */}
        <div className="flex items-start">
          <div className="w-0.5 h-6 bg-coal"></div>
          <div className="flex-1 h-0.5 bg-coal"></div>
          <div className="w-0.5 h-6 bg-coal"></div>
        </div>
      </div>
    </div>
  );
}
