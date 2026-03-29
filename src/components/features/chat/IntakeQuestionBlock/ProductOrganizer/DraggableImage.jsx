import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Bars2Icon, MinusCircleIcon } from "@heroicons/react/24/solid";

/**
 * Draggable image thumbnail with creative status toggle below.
 * Toggle ON = "Use as ad creative" (ready). Toggle OFF = "Generate ad from this" (needs_work).
 */
export default function DraggableImage({ image, groupId, onRemoveImage, status, onStatusChange }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    data: { groupId, source: "organizer" },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const isReady = status === "ready";

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="flex flex-col gap-1.5 px-2 py-1.5 rounded-md bg-slate/5 border border-slate/10 cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-center gap-2">
        <Bars2Icon className="w-3 h-3 text-slate/30 shrink-0" />
        <img src={image.url} alt={image.name || "Product"} className="w-8 h-8 rounded object-cover shrink-0" />
        <span className="text-[11px] text-ink/70 truncate flex-1">{image.name || "Product"}</span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onRemoveImage(image.id)}
          className="p-0.5 rounded hover:bg-slate/10 text-slate/30 hover:text-red-400 transition-colors shrink-0"
        >
          <MinusCircleIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Creative status toggle */}
      <div
        className="flex items-center gap-2 pl-5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          role="switch"
          aria-checked={isReady}
          onClick={() => onStatusChange?.(image.id, isReady ? "needs_work" : "ready")}
          className={`
            relative w-7 h-4 rounded-full shrink-0 transition-colors duration-200
            ${isReady ? "bg-plum" : "bg-slate/30"}
          `}
        >
          <span
            className={`
              absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-paper shadow-sm transition-transform duration-200
              ${isReady ? "translate-x-3" : "translate-x-0"}
            `}
          />
        </button>
        <span className="text-[11px] text-slate/60 select-none">
          {isReady ? "Use as ad creative" : "Generate ad from this"}
        </span>
      </div>
    </div>
  );
}
