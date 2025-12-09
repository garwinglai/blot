import Link from "next/link";

export default function CampaignListItem({ campaign, isActive }) {
  // Format the updated_at timestamp
  const updatedAt = campaign.updated_at
    ? new Date(campaign.updated_at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "";

  return (
    <Link
      href={`/campaigns/${campaign.id}`}
      className={`block px-3 py-1 rounded-lg cursor-pointer transition-all duration-300 group ${
        isActive ? "bg-white/20" : "hover:bg-white/10"
      }`}
    >
      <h3
        className={`text-sm font-light line-clamp-1 transition-colors ${
          isActive
            ? "text-white"
            : "text-neutral-light group-hover:text-white"
        }`}
      >
        {campaign.title}
      </h3>
      {updatedAt && (
        <p className="text-[10px] text-neutral-light/50 mt-0.5">
          {updatedAt}
        </p>
      )}
    </Link>
  );
}
