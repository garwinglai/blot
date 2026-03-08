import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Bars2Icon, MinusCircleIcon } from "@heroicons/react/24/solid";

/**
 * Draggable image thumbnail within a product group.
 */
export default function DraggableImage({ image, groupId, onRemoveImage }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    data: { groupId, source: "organizer" },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-slate/5 border border-slate/10 cursor-grab active:cursor-grabbing"
    >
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
  );
}
