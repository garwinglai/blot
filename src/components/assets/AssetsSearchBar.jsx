import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

export default function AssetsSearchBar({ value, onChange, placeholder = "Search assets..." }) {
  return (
    <div className="relative min-w-0 max-w-2xl mb-3">
      <MagnifyingGlassIcon className="w-5 h-5 text-neutral-dark/50 absolute left-3 top-1/2 transform -translate-y-1/2" />
      <input
        type="text"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full pl-10 pr-4 py-2 border border-neutral-dark/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white/80 transition-all duration-300"
      />
    </div>
  );
}
