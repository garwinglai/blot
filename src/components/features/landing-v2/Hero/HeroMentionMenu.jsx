import { CubeIcon, PhotoIcon } from "@heroicons/react/24/outline";

// Landing replica of the chat's @ / # mention dropdown. Same coal surface,
// same header, same 28px thumbnail rows — decorative only, so no buttons.
const HEADERS = { product: "Products", asset: "Assets" };

export default function HeroMentionMenu({ trigger, options, highlighted }) {
  const HeaderIcon = trigger === "product" ? CubeIcon : PhotoIcon;
  const RowIcon = HeaderIcon;

  return (
    <div className="absolute top-7 left-0 z-30 min-w-[240px] overflow-hidden rounded-lg border border-slate/30 bg-coal shadow-lg">
      <div className="flex items-center gap-1.5 px-3 pt-2 pb-1">
        <HeaderIcon className="h-3.5 w-3.5 text-slate/40" />
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate/40">
          {HEADERS[trigger]}
        </span>
      </div>

      {options.map((option, i) => (
        <div
          key={option.id}
          className={`flex w-full items-center gap-2.5 px-3 py-2 ${
            i === highlighted ? "bg-slate/20" : ""
          }`}
        >
          {option.url ? (
            <img
              src={option.url}
              alt=""
              className="h-7 w-7 shrink-0 rounded-md border border-slate/30 object-cover"
            />
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate/20">
              <RowIcon className="h-3.5 w-3.5 text-slate/50" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium leading-tight text-cream">
              {option.label}
            </div>
            <div className="mt-0.5 truncate text-[10px] leading-tight text-slate/50">
              {option.sub}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
