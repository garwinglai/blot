import { PlusIcon } from "@heroicons/react/24/outline";
import BrandColorCard from "./BrandColorCard";

export default function BrandColorsSection({ colors, onAddColor, onEditColor, onDeleteColor }) {
  return (
    <div className="mb-12 max-w-5xl">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Brand colors</h2>
      </div>
      <div className="rounded-2xl border-2 border-neutral-dark/30 p-6">
        {colors.length > 0 && (
          /* Colors Grid */
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 mb-4">
            {colors.map((color) => (
              <BrandColorCard
                key={color.id}
                color={color}
                onEdit={onEditColor}
                onDelete={onDeleteColor}
              />
            ))}
          </div>
        )}

        {/* Add Color Button */}
        <button
          onClick={onAddColor}
          className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-primary/10 transition-all duration-300 font-light"
        >
          <div className="relative flex items-center justify-center w-4 h-4">
            <div className="absolute inset-0 bg-primary/20 rounded-full animate-pulse" />
            <div className="relative w-4 h-4 bg-primary rounded-full flex items-center justify-center">
              <PlusIcon className="w-3 h-3 text-bg-light" strokeWidth={2.5} />
            </div>
          </div>
          <span className="text-sm text-primary">Add color</span>
        </button>
      </div>
    </div>
  );
}
