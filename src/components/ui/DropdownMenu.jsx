import { useRef, useEffect } from "react";

export default function DropdownMenu({ children, onClose, className = "" }) {
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        onClose();
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className={`absolute right-0 top-8 w-40 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-[100] ${className}`}
    >
      {children}
    </div>
  );
}

export function DropdownMenuItem({ icon: Icon, label, onClick, variant = "default" }) {
  const variantClasses = {
    default: "hover:bg-gray-50 text-gray-700",
    danger: "hover:bg-red-50 text-red-600",
  };

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center px-4 py-2 text-sm text-left transition-colors duration-150 cursor-pointer ${variantClasses[variant]}`}
    >
      {Icon && <Icon className="w-4 h-4 mr-3 flex-shrink-0" />}
      {label}
    </button>
  );
}
