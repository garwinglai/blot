import InfoPopover from "@/components/ui/InfoPopover";

export default function PageHeader({ title, subtitle, infoItems }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">
        {title}
      </h1>
      <div className="flex items-center gap-2">
        {infoItems && <InfoPopover items={infoItems} />}
        <span className="text-neutral-dark">{subtitle}</span>
      </div>
    </div>
  );
}
