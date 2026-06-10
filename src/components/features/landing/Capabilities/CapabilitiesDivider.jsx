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
          <div className="w-px h-4 bg-slate/40"></div>
          <div className="flex-1 h-px bg-slate/30"></div>
          <div className="w-px h-4 bg-slate/40"></div>
        </div>
      </div>
    </div>
  );
}
